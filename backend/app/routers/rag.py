import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models import ChatMessage, Document, DocumentChunk, Project
from app.schemas import (
    ChatMessageOut,
    ChatRequest,
    Citation,
    SearchRequest,
    SearchResponse,
    SearchResultItem,
)
from app.services.embeddings import embedding_service
from app.services.llm import llm_service

router = APIRouter(tags=["rag"])


async def _vector_search(
    session: AsyncSession, project_id: uuid.UUID, query_vec: list[float], top_k: int
) -> list[SearchResultItem]:
    distance_expr = DocumentChunk.embedding.cosine_distance(query_vec).label("distance")
    stmt = (
        select(DocumentChunk, Document.filename, distance_expr)
        .join(Document, DocumentChunk.document_id == Document.id)
        .where(DocumentChunk.project_id == project_id)
        .order_by(distance_expr.asc())
        .limit(top_k)
    )
    rows = (await session.execute(stmt)).all()
    return [
        SearchResultItem(
            chunk_id=chunk.id,
            document_id=chunk.document_id,
            filename=filename,
            chunk_index=chunk.chunk_index,
            section_title=chunk.section_title,
            content=chunk.content,
            similarity=round(max(0.0, min(1.0, 1.0 - float(dist))), 4),
        )
        for chunk, filename, dist in rows
    ]


@router.post("/api/projects/{project_id}/search", response_model=SearchResponse)
async def semantic_search(
    project_id: uuid.UUID,
    payload: SearchRequest,
    session: AsyncSession = Depends(get_db),
) -> SearchResponse:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    query_vec = await embedding_service.embed_query(payload.query)
    results = await _vector_search(session, project_id, query_vec, payload.top_k)
    return SearchResponse(query=payload.query, results=results)


@router.get("/api/projects/{project_id}/chat/history", response_model=list[ChatMessageOut])
async def get_chat_history(
    project_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> list[ChatMessageOut]:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    rows = (
        await session.execute(
            select(ChatMessage)
            .where(ChatMessage.project_id == project_id)
            .order_by(ChatMessage.created_at.asc())
        )
    ).scalars().all()
    return [ChatMessageOut.model_validate(m) for m in rows]


@router.delete("/api/projects/{project_id}/chat/history", status_code=status.HTTP_204_NO_CONTENT)
async def clear_chat_history(
    project_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> None:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    await session.execute(delete(ChatMessage).where(ChatMessage.project_id == project_id))
    await session.commit()


@router.post("/api/projects/{project_id}/chat", response_model=ChatMessageOut)
async def rag_chat_message(
    project_id: uuid.UUID,
    payload: ChatRequest,
    session: AsyncSession = Depends(get_db),
) -> ChatMessageOut:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")

    question = payload.message.strip()
    user_msg = ChatMessage(
        project_id=project_id,
        role="user",
        content=question,
        citations=[],
    )
    session.add(user_msg)
    await session.commit()

    hist_rows = (
        await session.execute(
            select(ChatMessage)
            .where(ChatMessage.project_id == project_id)
            .order_by(ChatMessage.created_at.desc())
            .limit(8)
        )
    ).scalars().all()
    history = [
        {"role": m.role, "content": m.content}
        for m in reversed(list(hist_rows))
        if m.id != user_msg.id
    ]

    query_vec = await embedding_service.embed_query(question)
    hits = await _vector_search(session, project_id, query_vec, payload.top_k)

    context_chunks = [
        {
            "filename": h.filename,
            "section_title": h.section_title,
            "chunk_index": h.chunk_index,
            "content": h.content,
        }
        for h in hits
    ]
    answer = await llm_service.rag_chat(question, context_chunks, history)

    citations = [
        Citation(
            document_id=str(h.document_id),
            filename=h.filename,
            chunk_id=str(h.chunk_id),
            chunk_index=h.chunk_index,
            section_title=h.section_title,
            snippet=h.content,
            score=h.similarity,
        ).model_dump()
        for h in hits
    ]

    assistant_msg = ChatMessage(
        project_id=project_id,
        role="assistant",
        content=answer,
        citations=citations,
    )
    session.add(assistant_msg)
    await session.commit()
    await session.refresh(assistant_msg)
    return ChatMessageOut.model_validate(assistant_msg)
