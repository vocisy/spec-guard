import logging
import re
import uuid
from datetime import datetime, timezone

from sqlalchemy import delete, select

from app.db import AsyncSessionLocal
from app.models import Document, DocumentChunk, Issue, Project, Requirement
from app.services.embeddings import embedding_service
from app.services.llm import llm_service

logger = logging.getLogger(__name__)


def _next_code_number(existing_codes: list[str]) -> int:
    max_num = 0
    for code in existing_codes:
        m = re.search(r"(\d+)$", code)
        if m:
            max_num = max(max_num, int(m.group(1)))
    return max_num + 1


async def _set_project_status(project_id: uuid.UUID, status: str, message: str, done: bool = False) -> None:
    async with AsyncSessionLocal() as session:
        project = await session.get(Project, project_id)
        if not project:
            return
        project.analysis_status = status
        project.analysis_message = message
        if done:
            project.last_analyzed_at = datetime.now(timezone.utc)
        await session.commit()


async def run_project_analysis(project_id: uuid.UUID, reextract: bool = False) -> None:
    try:
        await _set_project_status(project_id, "running", "Подготовка документов проекта...")

        async with AsyncSessionLocal() as session:
            docs_result = await session.execute(
                select(Document)
                .where(Document.project_id == project_id, Document.status == "ready")
                .order_by(Document.created_at.asc())
            )
            ready_docs = list(docs_result.scalars().all())
            if not ready_docs:
                await _set_project_status(
                    project_id,
                    "failed",
                    "Нет готовых документов для анализа. Загрузите файлы и дождитесь индексации.",
                )
                return

            if reextract:
                await session.execute(delete(Issue).where(Issue.project_id == project_id))
                await session.execute(
                    delete(Requirement).where(
                        Requirement.project_id == project_id,
                        Requirement.document_id.isnot(None),
                    )
                )
                await session.commit()

            existing_reqs_res = await session.execute(
                select(Requirement)
                .where(Requirement.project_id == project_id)
                .order_by(Requirement.created_at.asc())
            )
            existing_reqs = list(existing_reqs_res.scalars().all())
            docs_with_reqs = {r.document_id for r in existing_reqs if r.document_id}
            next_num = _next_code_number([r.code for r in existing_reqs])

        # Stage A: Extract requirements from ready documents that have none yet
        docs_to_extract = [d for d in ready_docs if d.id not in docs_with_reqs]
        for idx, doc in enumerate(docs_to_extract, start=1):
            await _set_project_status(
                project_id,
                "running",
                f"Извлечение требований из {doc.filename} ({idx}/{len(docs_to_extract)})...",
            )
            extracted = await llm_service.extract_requirements(doc.filename, doc.raw_text)
            if not extracted:
                continue
            async with AsyncSessionLocal() as session:
                new_reqs: list[Requirement] = []
                for item in extracted:
                    code = f"REQ-{next_num:03d}"
                    next_num += 1
                    new_reqs.append(
                        Requirement(
                            project_id=project_id,
                            document_id=doc.id,
                            code=code,
                            category=item.category,
                            priority=item.priority,
                            text=item.text.strip(),
                            source_quote=item.source_quote.strip()[:400],
                            status="draft",
                        )
                    )
                session.add_all(new_reqs)
                await session.commit()

        # Reload all project requirements
        async with AsyncSessionLocal() as session:
            reqs_res = await session.execute(
                select(Requirement)
                .where(Requirement.project_id == project_id)
                .order_by(Requirement.code.asc())
            )
            all_reqs = list(reqs_res.scalars().all())
            doc_names = {d.id: d.filename for d in ready_docs}

        if not all_reqs:
            await _set_project_status(
                project_id,
                "completed",
                "Документы обработаны, но требования не найдены.",
                done=True,
            )
            return

        # Stage B: Embed requirements & retrieve cross-document RAG context
        await _set_project_status(
            project_id,
            "running",
            f"Семантический поиск связей и конфликтов для {len(all_reqs)} требований...",
        )

        # Encode in batches via query encoder for retrieval against document chunks
        req_vectors: list[list[float]] = []
        for req in all_reqs:
            req_vectors.append(await embedding_service.embed_query(req.text))

        # Retrieve top-4 cross-document chunks per requirement
        audit_payloads: list[dict] = []
        has_multiple_docs = len(ready_docs) > 1
        async with AsyncSessionLocal() as session:
            for req, vec in zip(all_reqs, req_vectors):
                distance_expr = DocumentChunk.embedding.cosine_distance(vec).label("distance")
                stmt = (
                    select(DocumentChunk, Document.filename, distance_expr)
                    .join(Document, DocumentChunk.document_id == Document.id)
                    .where(DocumentChunk.project_id == project_id)
                )
                if has_multiple_docs and req.document_id is not None:
                    stmt = stmt.where(DocumentChunk.document_id != req.document_id)
                stmt = stmt.order_by(distance_expr.asc()).limit(4)
                rows = (await session.execute(stmt)).all()
                context_items = [
                    {
                        "filename": filename,
                        "section_title": chunk.section_title,
                        "similarity": round(max(0.0, 1.0 - float(dist)), 3),
                        "snippet": chunk.content[:550],
                    }
                    for chunk, filename, dist in rows
                ]
                audit_payloads.append(
                    {
                        "code": req.code,
                        "source_document": doc_names.get(req.document_id, "Добавлено вручную"),
                        "category": req.category,
                        "priority": req.priority,
                        "text": req.text,
                        "cross_document_context": context_items,
                    }
                )

        # Stage C: Batched LLM audit
        all_codes = [{"code": r.code, "text": r.text} for r in all_reqs]
        req_by_code = {r.code: r for r in all_reqs}
        batch_size = 6
        all_findings = []
        total_batches = (len(audit_payloads) + batch_size - 1) // batch_size

        for b_idx in range(total_batches):
            batch = audit_payloads[b_idx * batch_size : (b_idx + 1) * batch_size]
            await _set_project_status(
                project_id,
                "running",
                f"AI-аудит требований (пакет {b_idx + 1}/{total_batches})...",
            )
            findings = await llm_service.audit_requirements_batch(batch, all_codes)
            all_findings.extend(findings)

        # Stage D: Persist findings (replace previous open issues cleanly)
        async with AsyncSessionLocal() as session:
            await session.execute(
                delete(Issue).where(Issue.project_id == project_id, Issue.status == "open")
            )

            flagged_req_ids: set[uuid.UUID] = set()
            inserted_count = 0
            for f in all_findings:
                target_req = req_by_code.get(f.requirement_code)
                if not target_req:
                    continue
                conflicting_req = (
                    req_by_code.get(f.conflicting_requirement_code)
                    if f.conflicting_requirement_code and f.conflicting_requirement_code != f.requirement_code
                    else None
                )
                session.add(
                    Issue(
                        project_id=project_id,
                        requirement_id=target_req.id,
                        conflicting_requirement_id=conflicting_req.id if conflicting_req else None,
                        issue_type=f.issue_type,
                        severity=f.severity,
                        explanation=f.explanation.strip(),
                        suggested_fix=f.suggested_fix.strip(),
                        status="open",
                    )
                )
                inserted_count += 1
                if f.severity in ("critical", "warning"):
                    flagged_req_ids.add(target_req.id)

            reqs_res = await session.execute(
                select(Requirement).where(Requirement.project_id == project_id)
            )
            for req in reqs_res.scalars().all():
                if req.id in flagged_req_ids:
                    req.status = "needs_fix"
                elif req.status == "draft":
                    req.status = "approved"

            await session.commit()

        await _set_project_status(
            project_id,
            "completed",
            f"Аудит завершен: требований {len(all_reqs)}, найдено замечаний {inserted_count}.",
            done=True,
        )
        logger.info("Analysis completed for project %s: %d reqs, %d issues", project_id, len(all_reqs), inserted_count)
    except Exception as exc:
        logger.exception("Analysis failed for project %s: %s", project_id, exc)
        await _set_project_status(project_id, "failed", f"Ошибка анализа: {str(exc)[:400]}")
