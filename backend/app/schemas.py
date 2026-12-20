import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    status: str
    db: str
    embedding_model: str
    embedding_loaded: bool
    llm_model: str
    thinking_level: str


# --- Projects ---

class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: str = ""


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None


class ProjectSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str
    analysis_status: str
    analysis_message: str
    last_analyzed_at: datetime | None
    created_at: datetime
    updated_at: datetime
    doc_count: int = 0
    ready_doc_count: int = 0
    req_count: int = 0
    open_issues_count: int = 0
    critical_issues_count: int = 0
    warning_issues_count: int = 0
    info_issues_count: int = 0
    health_score: int | None = None


# --- Documents ---

class DocumentTextCreate(BaseModel):
    filename: str = Field(..., min_length=1, max_length=255)
    content: str = Field(..., min_length=1)


class DocumentChunkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    document_id: uuid.UUID
    chunk_index: int
    section_title: str | None
    content: str
    created_at: datetime


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    filename: str
    content_type: str
    status: str
    error_message: str | None
    chunk_count: int
    char_count: int
    created_at: datetime


class DocumentDetailOut(DocumentOut):
    chunks: list[DocumentChunkOut] = []


# --- Requirements ---

RequirementCategory = Literal["functional", "non_functional", "constraint", "business"]
RequirementPriority = Literal["low", "medium", "high"]
RequirementStatus = Literal["draft", "needs_fix", "approved"]


class RequirementCreate(BaseModel):
    category: RequirementCategory = "functional"
    priority: RequirementPriority = "medium"
    text: str = Field(..., min_length=1)
    source_quote: str | None = None
    document_id: uuid.UUID | None = None


class RequirementUpdate(BaseModel):
    category: RequirementCategory | None = None
    priority: RequirementPriority | None = None
    text: str | None = Field(default=None, min_length=1)
    source_quote: str | None = None
    status: RequirementStatus | None = None


class RequirementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    document_id: uuid.UUID | None
    document_filename: str | None = None
    code: str
    category: str
    priority: str
    text: str
    source_quote: str | None
    status: str
    open_issues_count: int = 0
    created_at: datetime
    updated_at: datetime


# --- Issues & Analysis ---

IssueType = Literal["ambiguity", "conflict", "missing_detail"]
IssueSeverity = Literal["critical", "warning", "info"]
IssueStatus = Literal["open", "resolved", "dismissed"]


class AnalyzeRequest(BaseModel):
    reextract: bool = False


class AnalyzeResponse(BaseModel):
    status: str
    message: str


class IssueUpdate(BaseModel):
    status: IssueStatus


class IssueOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    requirement_id: uuid.UUID
    requirement_code: str = ""
    requirement_text: str = ""
    conflicting_requirement_id: uuid.UUID | None
    conflicting_requirement_code: str | None = None
    conflicting_requirement_text: str | None = None
    issue_type: str
    severity: str
    explanation: str
    suggested_fix: str
    status: str
    created_at: datetime


class ApplyFixResponse(BaseModel):
    issue: IssueOut
    requirement: RequirementOut
    health_score: int | None


# --- Search & Chat ---

class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1)
    top_k: int = Field(default=6, ge=1, le=20)


class SearchResultItem(BaseModel):
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    filename: str
    chunk_index: int
    section_title: str | None
    content: str
    similarity: float


class SearchResponse(BaseModel):
    query: str
    results: list[SearchResultItem]


class Citation(BaseModel):
    document_id: str
    filename: str
    chunk_id: str
    chunk_index: int
    section_title: str | None = None
    snippet: str
    score: float


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1)
    top_k: int = Field(default=5, ge=1, le=12)


class ChatMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    role: str
    content: str
    citations: list[Citation] = []
    created_at: datetime
