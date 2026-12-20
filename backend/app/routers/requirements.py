import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models import Document, Issue, Project, Requirement
from app.schemas import RequirementCreate, RequirementOut, RequirementUpdate

router = APIRouter(tags=["requirements"])


async def _serialize_requirements(
    session: AsyncSession, reqs: list[Requirement]
) -> list[RequirementOut]:
    if not reqs:
        return []
    req_ids = [r.id for r in reqs]
    doc_ids = {r.document_id for r in reqs if r.document_id is not None}

    doc_map: dict[uuid.UUID, str] = {}
    if doc_ids:
        doc_rows = (
            await session.execute(select(Document.id, Document.filename).where(Document.id.in_(doc_ids)))
        ).all()
        doc_map = {did: fname for did, fname in doc_rows}

    issue_rows = (
        await session.execute(
            select(Issue.requirement_id, func.count(Issue.id))
            .where(Issue.requirement_id.in_(req_ids), Issue.status == "open")
            .group_by(Issue.requirement_id)
        )
    ).all()
    issue_counts = {rid: int(cnt) for rid, cnt in issue_rows}

    return [
        RequirementOut(
            id=r.id,
            project_id=r.project_id,
            document_id=r.document_id,
            document_filename=doc_map.get(r.document_id) if r.document_id else None,
            code=r.code,
            category=r.category,
            priority=r.priority,
            text=r.text,
            source_quote=r.source_quote,
            status=r.status,
            open_issues_count=issue_counts.get(r.id, 0),
            created_at=r.created_at,
            updated_at=r.updated_at,
        )
        for r in reqs
    ]


@router.get("/api/projects/{project_id}/requirements", response_model=list[RequirementOut])
async def list_requirements(
    project_id: uuid.UUID,
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    priority: str | None = Query(default=None),
    q: str | None = Query(default=None),
    session: AsyncSession = Depends(get_db),
) -> list[RequirementOut]:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")

    stmt = select(Requirement).where(Requirement.project_id == project_id)
    if category:
        stmt = stmt.where(Requirement.category == category)
    if status_filter:
        stmt = stmt.where(Requirement.status == status_filter)
    if priority:
        stmt = stmt.where(Requirement.priority == priority)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Requirement.text.ilike(pattern), Requirement.code.ilike(pattern)))
    stmt = stmt.order_by(Requirement.code.asc())

    reqs = list((await session.execute(stmt)).scalars().all())
    return await _serialize_requirements(session, reqs)


@router.post(
    "/api/projects/{project_id}/requirements",
    response_model=RequirementOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_requirement(
    project_id: uuid.UUID,
    payload: RequirementCreate,
    session: AsyncSession = Depends(get_db),
) -> RequirementOut:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")

    existing_codes = (
        await session.execute(select(Requirement.code).where(Requirement.project_id == project_id))
    ).scalars().all()
    max_num = 0
    for c in existing_codes:
        m = re.search(r"(\d+)$", c)
        if m:
            max_num = max(max_num, int(m.group(1)))
    code = f"REQ-{max_num + 1:03d}"

    req = Requirement(
        project_id=project_id,
        document_id=payload.document_id,
        code=code,
        category=payload.category,
        priority=payload.priority,
        text=payload.text.strip(),
        source_quote=payload.source_quote.strip() if payload.source_quote else None,
        status="draft",
    )
    session.add(req)
    await session.commit()
    await session.refresh(req)
    return (await _serialize_requirements(session, [req]))[0]


@router.patch("/api/requirements/{requirement_id}", response_model=RequirementOut)
async def update_requirement(
    requirement_id: uuid.UUID,
    payload: RequirementUpdate,
    session: AsyncSession = Depends(get_db),
) -> RequirementOut:
    req = await session.get(Requirement, requirement_id)
    if not req:
        raise HTTPException(status_code=404, detail="Требование не найдено")

    if payload.category is not None:
        req.category = payload.category
    if payload.priority is not None:
        req.priority = payload.priority
    if payload.text is not None:
        req.text = payload.text.strip()
    if payload.source_quote is not None:
        req.source_quote = payload.source_quote.strip() or None
    if payload.status is not None:
        req.status = payload.status

    await session.commit()
    await session.refresh(req)
    return (await _serialize_requirements(session, [req]))[0]


@router.delete("/api/requirements/{requirement_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_requirement(
    requirement_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> None:
    req = await session.get(Requirement, requirement_id)
    if not req:
        raise HTTPException(status_code=404, detail="Требование не найдено")
    await session.delete(req)
    await session.commit()
