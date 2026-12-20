import re
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models import Document, Issue, Project, Requirement
from app.schemas import ProjectCreate, ProjectSummary, ProjectUpdate
from app.services.demo import DEMO_DOCS, DEMO_PROJECT_DESC, DEMO_PROJECT_NAME
from app.services.ingestion import ingest_document
from app.services.metrics import compute_health_score

router = APIRouter(prefix="/api/projects", tags=["projects"])


async def build_project_summary(session: AsyncSession, project: Project) -> ProjectSummary:
    doc_count = (
        await session.execute(select(func.count(Document.id)).where(Document.project_id == project.id))
    ).scalar_one()
    ready_doc_count = (
        await session.execute(
            select(func.count(Document.id)).where(
                Document.project_id == project.id, Document.status == "ready"
            )
        )
    ).scalar_one()
    req_count = (
        await session.execute(select(func.count(Requirement.id)).where(Requirement.project_id == project.id))
    ).scalar_one()

    open_issues_rows = (
        await session.execute(
            select(Issue.severity, func.count(Issue.id))
            .where(Issue.project_id == project.id, Issue.status == "open")
            .group_by(Issue.severity)
        )
    ).all()
    sev_map = {sev: cnt for sev, cnt in open_issues_rows}
    critical = int(sev_map.get("critical", 0))
    warning = int(sev_map.get("warning", 0))
    info = int(sev_map.get("info", 0))
    open_total = critical + warning + info

    return ProjectSummary(
        id=project.id,
        name=project.name,
        description=project.description,
        analysis_status=project.analysis_status,
        analysis_message=project.analysis_message,
        last_analyzed_at=project.last_analyzed_at,
        created_at=project.created_at,
        updated_at=project.updated_at,
        doc_count=int(doc_count),
        ready_doc_count=int(ready_doc_count),
        req_count=int(req_count),
        open_issues_count=open_total,
        critical_issues_count=critical,
        warning_issues_count=warning,
        info_issues_count=info,
        health_score=compute_health_score(int(req_count), critical, warning, info),
    )


@router.get("", response_model=list[ProjectSummary])
async def list_projects(session: AsyncSession = Depends(get_db)) -> list[ProjectSummary]:
    result = await session.execute(select(Project).order_by(Project.updated_at.desc()))
    projects = list(result.scalars().all())
    return [await build_project_summary(session, p) for p in projects]


@router.post("", response_model=ProjectSummary, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    session: AsyncSession = Depends(get_db),
) -> ProjectSummary:
    project = Project(name=payload.name.strip(), description=payload.description.strip())
    session.add(project)
    await session.commit()
    await session.refresh(project)
    return await build_project_summary(session, project)


@router.post("/demo", response_model=ProjectSummary, status_code=status.HTTP_201_CREATED)
async def create_demo_project(
    background_tasks: BackgroundTasks,
    session: AsyncSession = Depends(get_db),
) -> ProjectSummary:
    project = Project(name=DEMO_PROJECT_NAME, description=DEMO_PROJECT_DESC)
    session.add(project)
    await session.commit()
    await session.refresh(project)

    for filename, content in DEMO_DOCS:
        raw_bytes = content.encode("utf-8")
        doc = Document(
            project_id=project.id,
            filename=filename,
            content_type="md",
            raw_text="",
            status="processing",
            char_count=len(content),
        )
        session.add(doc)
        await session.commit()
        await session.refresh(doc)
        background_tasks.add_task(ingest_document, doc.id, filename, raw_bytes)

    return await build_project_summary(session, project)


@router.get("/{project_id}", response_model=ProjectSummary)
async def get_project(
    project_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> ProjectSummary:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    return await build_project_summary(session, project)


@router.patch("/{project_id}", response_model=ProjectSummary)
async def update_project(
    project_id: uuid.UUID,
    payload: ProjectUpdate,
    session: AsyncSession = Depends(get_db),
) -> ProjectSummary:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    if payload.name is not None:
        project.name = payload.name.strip()
    if payload.description is not None:
        project.description = payload.description.strip()
    await session.commit()
    await session.refresh(project)
    return await build_project_summary(session, project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> None:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    await session.delete(project)
    await session.commit()


@router.get("/{project_id}/export")
async def export_project_markdown(
    project_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> Response:
    project = await session.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    summary = await build_project_summary(session, project)

    reqs = (
        await session.execute(
            select(Requirement)
            .where(Requirement.project_id == project_id)
            .order_by(Requirement.code.asc())
        )
    ).scalars().all()
    issues = (
        await session.execute(
            select(Issue).where(Issue.project_id == project_id).order_by(Issue.created_at.asc())
        )
    ).scalars().all()
    req_map = {r.id: r for r in reqs}

    category_labels = {
        "functional": "Функциональные требования",
        "non_functional": "Нефункциональные требования",
        "constraint": "Ограничения",
        "business": "Бизнес-правила",
    }
    type_labels = {
        "conflict": "Конфликт",
        "ambiguity": "Неоднозначность",
        "missing_detail": "Пробел в деталях",
    }

    lines = [
        f"# {project.name}",
        "",
        project.description or "Спецификация и отчет аудита SpecGuard.",
        "",
        f"- Документов: {summary.ready_doc_count} / {summary.doc_count}",
        f"- Требований: {summary.req_count}",
        f"- Открытых замечаний: {summary.open_issues_count} (критичных: {summary.critical_issues_count})",
        f"- Индекс здоровья спеки: {summary.health_score if summary.health_score is not None else 'не рассчитан'}",
        "",
        "## Реестр требований",
        "",
    ]

    for cat_key, cat_title in category_labels.items():
        cat_reqs = [r for r in reqs if r.category == cat_key]
        if not cat_reqs:
            continue
        lines.append(f"### {cat_title}")
        lines.append("")
        for r in cat_reqs:
            lines.append(f"- **{r.code}** ({r.priority}, статус: {r.status}): {r.text}")
        lines.append("")

    lines.append("## Замечания аудита")
    lines.append("")
    if not issues:
        lines.append("Замечания отсутствуют.")
    else:
        for iss in issues:
            target = req_map.get(iss.requirement_id)
            code = target.code if target else "REQ"
            lines.append(
                f"### {code}: {type_labels.get(iss.issue_type, iss.issue_type)} ({iss.severity}, {iss.status})"
            )
            lines.append("")
            lines.append(f"Причина: {iss.explanation}")
            lines.append("")
            lines.append(f"Предложенная формулировка: {iss.suggested_fix}")
            lines.append("")

    slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", project.name.lower()).strip("-") or "project"
    return Response(
        content="\n".join(lines),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="specguard-{slug}.md"'},
    )
