# SpecGuard

AI/RAG workspace for technical documentation and requirements auditing.

Upload project specifications (Markdown, TXT, or PDF), index them into PostgreSQL with `pgvector`, extract atomic requirements, detect cross-document conflicts and ambiguities with `gemini-helium`, apply suggested fixes in one click, and query your knowledge base through a cited RAG chat and semantic search.

## Architecture

- **Backend (`backend/`)**: FastAPI, SQLAlchemy 2.0 (async) + `asyncpg`, Alembic, `pgvector`
  - Embeddings: `google/embeddinggemma-2` (text-only mode, 768-dim vectors)
  - LLM: `gemini-helium` (`thinking_level="low"`) via `google-genai` SDK with structured JSON outputs
- **Frontend (`frontend/`)**: React 19, TypeScript, Vite, Tailwind CSS
- **Database**: PostgreSQL 16 with `pgvector` HNSW cosine index

## Local Development

```bash
cp .env.example .env
# Set GEMINI_API_KEY and DATABASE_URL

cd backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000
```

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

API docs are available at `http://127.0.0.1:8000/docs`.

## Main API Endpoints

- `GET /api/health`
- `GET/POST /api/projects`, `POST /api/projects/demo`, `GET/PATCH/DELETE /api/projects/{id}`
- `GET /api/projects/{id}/export` (Markdown report download)
- `GET/POST /api/projects/{id}/documents`, `POST /api/projects/{id}/documents/text`, `GET/DELETE /api/documents/{id}`
- `GET/POST /api/projects/{id}/requirements`, `PATCH/DELETE /api/requirements/{id}`
- `POST /api/projects/{id}/analyze`, `GET /api/projects/{id}/issues`
- `POST /api/issues/{id}/apply-fix`, `PATCH /api/issues/{id}`
- `POST /api/projects/{id}/search`
- `GET/DELETE /api/projects/{id}/chat/history`, `POST /api/projects/{id}/chat`
