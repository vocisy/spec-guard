export interface ProjectSummary {
  id: string
  name: string
  description: string
  analysis_status: 'idle' | 'running' | 'completed' | 'failed'
  analysis_message: string
  last_analyzed_at: string | null
  created_at: string
  updated_at: string
  doc_count: number
  ready_doc_count: number
  req_count: number
  open_issues_count: number
  critical_issues_count: number
  warning_issues_count: number
  info_issues_count: number
  health_score: number | null
}

export interface DocumentItem {
  id: string
  project_id: string
  filename: string
  content_type: string
  status: 'pending' | 'processing' | 'ready' | 'failed'
  error_message: string | null
  chunk_count: number
  char_count: number
  created_at: string
}

export interface DocumentChunk {
  id: string
  document_id: string
  chunk_index: number
  section_title: string | null
  content: string
  created_at: string
}

export interface DocumentDetail extends DocumentItem {
  chunks: DocumentChunk[]
}

export type RequirementCategory = 'functional' | 'non_functional' | 'constraint' | 'business'
export type RequirementPriority = 'low' | 'medium' | 'high'
export type RequirementStatus = 'draft' | 'needs_fix' | 'approved'

export interface RequirementItem {
  id: string
  project_id: string
  document_id: string | null
  document_filename: string | null
  code: string
  category: RequirementCategory
  priority: RequirementPriority
  text: string
  source_quote: string | null
  status: RequirementStatus
  open_issues_count: number
  created_at: string
  updated_at: string
}

export type IssueType = 'ambiguity' | 'conflict' | 'missing_detail'
export type IssueSeverity = 'critical' | 'warning' | 'info'
export type IssueStatus = 'open' | 'resolved' | 'dismissed'

export interface IssueItem {
  id: string
  project_id: string
  requirement_id: string
  requirement_code: string
  requirement_text: string
  conflicting_requirement_id: string | null
  conflicting_requirement_code: string | null
  conflicting_requirement_text: string | null
  issue_type: IssueType
  severity: IssueSeverity
  explanation: string
  suggested_fix: string
  status: IssueStatus
  created_at: string
}

export interface ApplyFixResponse {
  issue: IssueItem
  requirement: RequirementItem
  health_score: number | null
}

export interface SearchResultItem {
  chunk_id: string
  document_id: string
  filename: string
  chunk_index: number
  section_title: string | null
  content: string
  similarity: number
}

export interface Citation {
  document_id: string
  filename: string
  chunk_id: string
  chunk_index: number
  section_title: string | null
  snippet: string
  score: number
}

export interface ChatMessage {
  id: string
  project_id: string
  role: 'user' | 'assistant'
  content: string
  citations: Citation[]
  created_at: string
}
