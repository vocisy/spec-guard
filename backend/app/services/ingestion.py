import logging
import uuid

from sqlalchemy import delete, select

from app.db import AsyncSessionLocal
from app.models import Document, DocumentChunk
from app.services.embeddings import embedding_service
from app.services.parser import chunk_sections, extract_text_from_bytes

logger = logging.getLogger(__name__)


async def ingest_document(document_id: uuid.UUID, filename: str, raw_bytes: bytes) -> None:
    """Parse, chunk, embed, and store chunks for a single uploaded document."""
    try:
        full_text, sections = extract_text_from_bytes(filename, raw_bytes)
        if not full_text.strip():
            raise ValueError("Не удалось извлечь текст из документа (файл пуст или содержит только изображения)")

        parsed_chunks = chunk_sections(sections)
        if not parsed_chunks:
            raise ValueError("После разбиения документа не осталось текстовых фрагментов")

        async with AsyncSessionLocal() as session:
            doc = await session.get(Document, document_id)
            if not doc:
                return
            doc.raw_text = full_text
            doc.char_count = len(full_text)
            doc.status = "processing"
            await session.commit()
            project_id = doc.project_id

        embeddings = await embedding_service.embed_documents([c.content for c in parsed_chunks])

        async with AsyncSessionLocal() as session:
            doc = await session.get(Document, document_id)
            if not doc:
                return
            await session.execute(delete(DocumentChunk).where(DocumentChunk.document_id == document_id))
            chunk_models = [
                DocumentChunk(
                    document_id=document_id,
                    project_id=project_id,
                    chunk_index=chunk.chunk_index,
                    section_title=chunk.section_title,
                    content=chunk.content,
                    embedding=vec,
                )
                for chunk, vec in zip(parsed_chunks, embeddings)
            ]
            session.add_all(chunk_models)
            doc.chunk_count = len(chunk_models)
            doc.status = "ready"
            doc.error_message = None
            await session.commit()
            logger.info("Document %s (%s) indexed: %d chunks", filename, document_id, len(chunk_models))
    except Exception as exc:
        logger.exception("Failed to ingest document %s (%s): %s", filename, document_id, exc)
        async with AsyncSessionLocal() as session:
            doc = await session.get(Document, document_id)
            if doc:
                doc.status = "failed"
                doc.error_message = str(exc)[:1000]
                await session.commit()
