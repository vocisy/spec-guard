import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models import Issue, Project, Requirement
from app.routers.requirements import _serialize_requirements
from app.schemas import AnalyzeRequest, AnalyzeResponse, ApplyFixResponse, IssueOut, IssueUpdate
from app.services.analyzer import run_project_analysis
from app.services.metrics import compute_health_score

router = APIRouter(tags=["analysis"])


async def _serialize_issues(session: AsyncSession, issues: list[Issue]) -> list[IssueOut]:
    if not issues:
        return []
    req_ids: set[uuid.UUID] = set()
    for iss in issues:
        req_ids.add(iss.requirement_id)
        if iss.conflicting_requirement_id:
            req_ids.add(iss.conflicting_requirement_id)
    req_rows = (
        await session.execute(select(Requirement).where(Requirement.id.in_(req_ids)))
    ).scalars().all()
    req_map = {r.id: r for r in req_rows}

    result: list[IssueOut] = []
    for iss in issues:
        target = req_map.get(iss.requirement_id)
        conflict = req_map.get(iss.conflicting_requirement_id) if iss.conflicting_requirement_id else None
        result.append(
            IssueOut(
                id=iss.id,
                project_id=iss.project_id,
                requirement_id=iss.requirement_id,
                requirement_code=target.code if target else "",
                requirement_text=target.text if target else "",
                conflicting_requirement_id=iss.conflicting_requirement_id,
                conflicting_requirement_code=conflict.code if conflict else None,
                conflicting_requirement_text=conflict.text if conflict else None,
                issue_type=iss.issue_type,
                severity=iss.severity,
                explanation=iss.explanation,
                suggested_fix=iss.suggested_fix,
                status=iss.status,
                created_at=iss.created_at,
            )
        )
    return result


@router.post(
    "/api/projects/{project_id}/analyze",
    response_model=AnalyzeResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def analyze_project(
    project_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    payload: AnalyzeRequest | None = None,
    session: AsyncSession = Depends(get_db),
) -> AnalyzeResponse:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    if project.analysis_status == "running":
        raise HTTPException(status_code=409, detail="Анализ проекта уже выполняется")

    reextract = payload.reextract if payload else False
    project.analysis_status = "running"
    project.analysis_message = "Запуск AI-аудита..."
    await session.commit()

    background_tasks.add_task(run_project_analysis, project_id, reextract)
    return AnalyzeResponse(status="running", message="Аудит запущен в фоновом режиме")


@router.get("/api/projects/{project_id}/issues", response_model=list[IssueOut])
async def list_issues(
    project_id: uuid.UUID,
    severity: str | None = Query(default=None),
    issue_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    requirement_id: uuid.UUID | None = Query(default=None),
    session: AsyncSession = Depends(get_db),
) -> list[IssueOut]:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")

    stmt = select(Issue).where(Issue.project_id == project_id)
    if severity:
        stmt = stmt.where(Issue.severity == severity)
    if issue_type:
        stmt = stmt.where(Issue.issue_type == issue_type)
    if status_filter:
        stmt = stmt.where(Issue.status == status_filter)
    if requirement_id:
        stmt = stmt.where(Issue.requirement_id == requirement_id)
    stmt = stmt.order_by(Issue.created_at.desc())

    issues = list((await session.execute(stmt)).scalars().all())
    return await _serialize_issues(session, issues)


@router.post("/api/issues/{issue_id}/apply-fix", response_model=ApplyFixResponse)
async def apply_issue_fix(
    issue_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> ApplyFixResponse:
    issue = await session.get(Issue, issue_id)
    if not issue:
        raise HTTPException(status_code=404, detail="Замечание не найдено")
    req = await session.get(Requirement, issue.requirement_id)
    if not req:
        raise HTTPException(status_code=404, detail="Связанное требование не найдено")

    req.text = issue.suggested_fix.strip()
    issue.status = "resolved"
    await session.flush()

    remaining_open = (
        await session.execute(
            select(func.count(Issue.id)).where(
                Issue.requirement_id == req.id,
                Issue.status == "open",
            )
        )
    ).scalar_one()
    if remaining_open == 0:
        req.status = "approved"

    await session.commit()
    await session.refresh(issue)
    await session.refresh(req)

    total_reqs = (
        await session.execute(
            select(func.count(Requirement.id)).where(Requirement.project_id == issue.project_id)
        )
    ).scalar_one()
    sev_rows = (
        await session.execute(
            select(Issue.severity, func.count(Issue.id))
            .where(Issue.project_id == issue.project_id, Issue.status == "open")
            .group_by(Issue.severity)
        )
    ).all()
    sev_map = {s: int(c) for s, c in sev_rows}
    score = compute_health_score(
        int(total_reqs),
        sev_map.get("critical", 0),
        sev_map.get("warning", 0),
        sev_map.get("info", 0),
    )

    issue_out = (await _serialize_issues(session, [issue]))[0]
    req_out = (await _serialize_requirements(session, [req]))[0]
    return ApplyFixResponse(issue=issue_out, requirement=req_out, health_score=score)


@router.patch("/api/issues/{issue_id}", response_model=IssueOut)
async def update_issue(
    issue_id: uuid.UUID,
    payload: IssueUpdate,
    session: AsyncSession = Depends(get_db),
) -> IssueOut:
    issue = await session.get(Issue, issue_id)
    if not issue:
        raise HTTPException(status_code=404, detail="Замечание не найдено")
    issue.status = payload.status
    await session.commit()
    await session.refresh(issue)
    return (await _serialize_issues(session, [issue]))[0]
