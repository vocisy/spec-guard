import type {
  ApplyFixResponse,
  ChatMessage,
  DocumentDetail,
  DocumentItem,
  IssueItem,
  IssueStatus,
  ProjectSummary,
  RequirementCategory,
  RequirementItem,
  RequirementPriority,
  RequirementStatus,
  SearchResultItem,
} from './types'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    let message = `Ошибка запроса (${res.status})`
    try {
      const data = await res.json()
      if (data?.detail) message = String(data.detail)
    } catch {
      // keep default message
    }
    throw new Error(message)
  }
  if (res.status === 204) {
    return undefined as T
  }
  return res.json() as Promise<T>
}

export const api = {
  listProjects: () => request<ProjectSummary[]>('/api/projects'),
  getProject: (id: string) => request<ProjectSummary>(`/api/projects/${id}`),
  createProject: (name: string, description: string) =>
    request<ProjectSummary>('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description }),
    }),
  createDemoProject: () => request<ProjectSummary>('/api/projects/demo', { method: 'POST' }),
  deleteProject: (id: string) => request<void>(`/api/projects/${id}`, { method: 'DELETE' }),

  listDocuments: (projectId: string) =>
    request<DocumentItem[]>(`/api/projects/${projectId}/documents`),
  getDocument: (docId: string) => request<DocumentDetail>(`/api/documents/${docId}`),
  uploadDocuments: (projectId: string, files: File[]) => {
    const form = new FormData()
    files.forEach((f) => form.append('files', f))
    return request<DocumentItem[]>(`/api/projects/${projectId}/documents`, {
      method: 'POST',
      body: form,
    })
  },
  uploadTextDocument: (projectId: string, filename: string, content: string) =>
    request<DocumentItem>(`/api/projects/${projectId}/documents/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, content }),
    }),
  deleteDocument: (docId: string) =>
    request<void>(`/api/documents/${docId}`, { method: 'DELETE' }),

  listRequirements: (
    projectId: string,
    params?: { category?: string; status?: string; priority?: string; q?: string }
  ) => {
    const qs = new URLSearchParams()
    if (params?.category) qs.set('category', params.category)
    if (params?.status) qs.set('status', params.status)
    if (params?.priority) qs.set('priority', params.priority)
    if (params?.q) qs.set('q', params.q)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request<RequirementItem[]>(`/api/projects/${projectId}/requirements${suffix}`)
  },
  createRequirement: (
    projectId: string,
    payload: {
      category: RequirementCategory
      priority: RequirementPriority
      text: string
      source_quote?: string
    }
  ) =>
    request<RequirementItem>(`/api/projects/${projectId}/requirements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  updateRequirement: (
    reqId: string,
    payload: {
      category?: RequirementCategory
      priority?: RequirementPriority
      text?: string
      status?: RequirementStatus
    }
  ) =>
    request<RequirementItem>(`/api/requirements/${reqId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteRequirement: (reqId: string) =>
    request<void>(`/api/requirements/${reqId}`, { method: 'DELETE' }),

  startAnalysis: (projectId: string, reextract: boolean) =>
    request<{ status: string; message: string }>(`/api/projects/${projectId}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reextract }),
    }),
  listIssues: (projectId: string, params?: { status?: string; requirement_id?: string }) => {
    const qs = new URLSearchParams()
    if (params?.status) qs.set('status', params.status)
    if (params?.requirement_id) qs.set('requirement_id', params.requirement_id)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request<IssueItem[]>(`/api/projects/${projectId}/issues${suffix}`)
  },
  applyFix: (issueId: string) =>
    request<ApplyFixResponse>(`/api/issues/${issueId}/apply-fix`, { method: 'POST' }),
  updateIssueStatus: (issueId: string, status: IssueStatus) =>
    request<IssueItem>(`/api/issues/${issueId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),

  search: (projectId: string, query: string, top_k: number) =>
    request<{ query: string; results: SearchResultItem[] }>(
      `/api/projects/${projectId}/search`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, top_k }),
      }
    ),

  getChatHistory: (projectId: string) =>
    request<ChatMessage[]>(`/api/projects/${projectId}/chat/history`),
  clearChatHistory: (projectId: string) =>
    request<void>(`/api/projects/${projectId}/chat/history`, { method: 'DELETE' }),
  sendChatMessage: (projectId: string, message: string, top_k = 5) =>
    request<ChatMessage>(`/api/projects/${projectId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, top_k }),
    }),
}
