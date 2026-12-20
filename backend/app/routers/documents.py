import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_db
from app.models import Document, DocumentChunk, Project
from app.schemas import DocumentChunkOut, DocumentDetailOut, DocumentOut, DocumentTextCreate
from app.services.ingestion import ingest_document
from app.services.parser import detect_content_type

router = APIRouter(tags=["documents"])


@router.get("/api/projects/{project_id}/documents", response_model=list[DocumentOut])
async def list_documents(
    project_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> list[DocumentOut]:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    res = await session.execute(
        select(Document).where(Document.project_id == project_id).order_by(Document.created_at.desc())
    )
    return [DocumentOut.model_validate(d) for d in res.scalars().all()]


@router.post(
    "/api/projects/{project_id}/documents",
    response_model=list[DocumentOut],
    status_code=status.HTTP_202_ACCEPTED,
)
async def upload_documents(
    project_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),
    session: AsyncSession = Depends(get_db),
) -> list[DocumentOut]:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    if not files:
        raise HTTPException(status_code=400, detail="Файлы не переданы")

    created: list[DocumentOut] = []
    max_bytes = settings.max_upload_mb * 1024 * 1024

    for upload in files:
        filename = (upload.filename or "document.txt").strip()[:255]
        raw_bytes = await upload.read()
        if len(raw_bytes) > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Файл {filename} превышает лимит {settings.max_upload_mb} МБ",
            )
        ctype = detect_content_type(filename)
        doc = Document(
            project_id=project_id,
            filename=filename,
            content_type=ctype,
            raw_text="",
            status="processing",
            char_count=len(raw_bytes),
        )
        session.add(doc)
        await session.commit()
        await session.refresh(doc)
        background_tasks.add_task(ingest_document, doc.id, filename, raw_bytes)
        created.append(DocumentOut.model_validate(doc))

    return created


@router.post(
    "/api/projects/{project_id}/documents/text",
    response_model=DocumentOut,
    status_code=status.HTTP_202_ACCEPTED,
)
async def upload_document_text(
    project_id: uuid.UUID,
    payload: DocumentTextCreate,
    background_tasks: BackgroundTasks,
    session: AsyncSession = Depends(get_db),
) -> DocumentOut:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")

    filename = payload.filename.strip()
    if "." not in filename:
        filename = f"{filename}.md"
    raw_bytes = payload.content.encode("utf-8")
    ctype = detect_content_type(filename)

    doc = Document(
        project_id=project_id,
        filename=filename[:255],
        content_type=ctype,
        raw_text="",
        status="processing",
        char_count=len(payload.content),
    )
    session.add(doc)
    await session.commit()
    await session.refresh(doc)
    background_tasks.add_task(ingest_document, doc.id, doc.filename, raw_bytes)
    return DocumentOut.model_validate(doc)


@router.get("/api/documents/{document_id}", response_model=DocumentDetailOut)
async def get_document_detail(
    document_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    doc = await session.get(Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Документ не найден")
    chunks_res = await session.execute(
        select(DocumentChunk)
        .where(DocumentChunk.document_id == document_id)
        .order_by(DocumentChunk.chunk_index.asc())
    )
    chunks = [DocumentChunkOut.model_validate(c) for c in chunks_res.scalars().all()]
    base = DocumentOut.model_validate(doc)
    return DocumentDetailOut(**base.model_dump(), chunks=chunks)


@router.delete("/api/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> None:
    doc = await session.get(Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Документ не найден")
    await session.delete(doc)
    await session.commit()
