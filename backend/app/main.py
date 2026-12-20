import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_db
from app.routers import analysis, documents, projects, rag, requirements
from app.schemas import HealthResponse
from app.services.embeddings import embedding_service

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-7s [%(name)s] %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Preload embedder in background so HTTP server starts quickly
    task = asyncio.create_task(_safe_preload())
    yield
    task.cancel()


async def _safe_preload() -> None:
    try:
        await embedding_service.preload()
    except Exception as exc:
        logger.warning("Embedder preload deferred/failed: %s", exc)


app = FastAPI(
    title="SpecGuard API",
    description="AI/RAG workspace for technical documentation and requirements auditing",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=HealthResponse, tags=["health"])
async def health_check(session: AsyncSession = Depends(get_db)) -> HealthResponse:
    db_status = "ok"
    try:
        await session.execute(text("SELECT 1"))
    except Exception:
        db_status = "error"
    return HealthResponse(
        status="ok" if db_status == "ok" else "degraded",
        db=db_status,
        embedding_model=settings.embedding_model,
        embedding_loaded=embedding_service.is_loaded,
        llm_model=settings.llm_model,
        thinking_level=settings.thinking_level,
    )


app.include_router(projects.router)
app.include_router(documents.router)
app.include_router(requirements.router)
app.include_router(analysis.router)
app.include_router(rag.router)
