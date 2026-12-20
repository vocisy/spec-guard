import { useCallback, useEffect, useState } from 'react'
import { Download, Menu, Trash2 } from 'lucide-react'
import { api } from './api'
import { AuditTab } from './components/AuditTab'
import { ChatTab } from './components/ChatTab'
import { DocumentsTab } from './components/DocumentsTab'
import { ModalDialog } from './components/ModalDialog'
import { SearchTab } from './components/SearchTab'
import { Sidebar } from './components/Sidebar'
import type { DocumentItem, IssueItem, ProjectSummary, RequirementItem } from './types'

type TabKey = 'documents' | 'audit' | 'chat' | 'search'

export function App() {
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabKey>('audit')
  const [documents, setDocuments] = useState<DocumentItem[]>([])
  const [requirements, setRequirements] = useState<RequirementItem[]>([])
  const [issues, setIssues] = useState<IssueItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [createName, setCreateName] = useState('')
  const [createDesc, setCreateDesc] = useState('')
  const [creating, setCreating] = useState(false)
  const [demoLoading, setDemoLoading] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const loadProjects = useCallback(async (preferredId?: string) => {
    const list = await api.listProjects()
    setProjects(list)
    setSelectedId((prev) => {
      if (preferredId && list.some((p) => p.id === preferredId)) return preferredId
      if (prev && list.some((p) => p.id === prev)) return prev
      return list[0]?.id ?? null
    })
  }, [])

  const loadProjectData = useCallback(
    async (projectId: string) => {
      const [summary, docs, reqs, iss] = await Promise.all([
        api.getProject(projectId),
        api.listDocuments(projectId),
        api.listRequirements(projectId),
        api.listIssues(projectId),
      ])
      setProjects((prev) => prev.map((p) => (p.id === summary.id ? summary : p)))
      setDocuments(docs)
      setRequirements(reqs)
      setIssues(iss)
    },
    []
  )

  useEffect(() => {
    loadProjects()
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Не удалось подключиться к API')
      )
      .finally(() => setLoading(false))
  }, [loadProjects])

  useEffect(() => {
    if (!selectedId) {
      setDocuments([])
      setRequirements([])
      setIssues([])
      return
    }
    loadProjectData(selectedId).catch((err: unknown) =>
      setError(err instanceof Error ? err.message : 'Не удалось загрузить данные проекта')
    )
  }, [selectedId, loadProjectData])

  const selectedProject = projects.find((p) => p.id === selectedId) ?? null

  const refreshActiveProject = useCallback(async () => {
    if (!selectedId) return
    await loadProjectData(selectedId)
  }, [selectedId, loadProjectData])

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!createName.trim()) return
    setCreating(true)
    setError(null)
    try {
      const created = await api.createProject(createName.trim(), createDesc.trim())
      setCreateName('')
      setCreateDesc('')
      setCreateOpen(false)
      await loadProjects(created.id)
      setActiveTab('documents')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось создать проект')
    } finally {
      setCreating(false)
    }
  }

  const handleCreateDemo = async () => {
    setDemoLoading(true)
    setError(null)
    try {
      const created = await api.createDemoProject()
      await loadProjects(created.id)
      setActiveTab('documents')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось создать демо-проект')
    } finally {
      setDemoLoading(false)
    }
  }

  const handleDeleteProject = async () => {
    if (!selectedProject) return
    setDeleting(true)
    setError(null)
    try {
      await api.deleteProject(selectedProject.id)
      setDeleteOpen(false)
      await loadProjects()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить проект')
    } finally {
      setDeleting(false)
    }
  }

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'documents', label: 'Документы' },
    { key: 'audit', label: 'Требования и аудит' },
    { key: 'chat', label: 'RAG-чат' },
    { key: 'search', label: 'Поиск' },
  ]

  return (
    <div className="min-h-screen flex bg-page text-ink">
      <Sidebar
        projects={projects}
        selectedId={selectedId}
        onSelect={(id) => setSelectedId(id)}
        onOpenCreate={() => setCreateOpen(true)}
        onCreateDemo={() => void handleCreateDemo()}
        demoLoading={demoLoading}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="flex-1 min-w-0">
        <header className="bg-surface border-b border-line px-4 sm:px-8 pt-5 pb-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                className="lg:hidden mt-1 rounded p-1.5 border border-line text-ink hover:bg-subtle shrink-0"
                aria-label="Открыть список проектов"
                onClick={() => setMobileMenuOpen(true)}
              >
                <Menu className="h-4 w-4" />
              </button>

              <div className="min-w-0">
                <h1 className="m-0 text-[26px] sm:text-[28px] font-bold tracking-[-0.03em] leading-tight truncate">
                  {selectedProject ? selectedProject.name : 'SpecGuard'}
                </h1>
                {selectedProject?.description && (
                  <p className="mt-1 mb-0 text-[15px] text-muted max-w-[70ch]">
                    {selectedProject.description}
                  </p>
                )}
              </div>
            </div>

            {selectedProject && (
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/api/projects/${selectedProject.id}/export`}
                  className="sg-btn-secondary no-underline"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Экспорт .md</span>
                </a>
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  aria-label="Удалить проект"
                  className="rounded-md border border-line p-2 text-muted hover:bg-[#fef2f2] hover:text-[#b91c1c]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {selectedProject && (
            <>
              <dl className="mt-5 mb-2 grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-3 border-t border-line pt-4">
                <div>
                  <dt className="text-[13px] text-muted">Документы</dt>
                  <dd className="m-0 mt-0.5 text-[18px] font-semibold tabular-nums text-ink">
                    {selectedProject.ready_doc_count} / {selectedProject.doc_count}
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] text-muted">Требования</dt>
                  <dd className="m-0 mt-0.5 text-[18px] font-semibold tabular-nums text-ink">
                    {selectedProject.req_count}
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] text-muted">Открытые замечания</dt>
                  <dd className="m-0 mt-0.5 text-[18px] font-semibold tabular-nums text-ink">
                    {selectedProject.open_issues_count}
                    {selectedProject.critical_issues_count > 0 ? (
                      <span className="ml-2 text-[13px] font-medium text-[#b91c1c]">
                        {selectedProject.critical_issues_count} крит.
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] text-muted">Здоровье спеки</dt>
                  <dd
                    className={`m-0 mt-0.5 text-[18px] font-semibold tabular-nums ${
                      selectedProject.health_score === null
                        ? 'text-muted'
                        : selectedProject.health_score >= 80
                          ? 'text-[#047857]'
                          : selectedProject.health_score >= 55
                            ? 'text-[#b45309]'
                            : 'text-[#b91c1c]'
                    }`}
                  >
                    {selectedProject.health_score !== null
                      ? `${selectedProject.health_score}%`
                      : 'нет данных'}
                  </dd>
                </div>
              </dl>

              <div
                role="tablist"
                aria-label="Разделы проекта"
                className="flex items-center gap-6 overflow-x-auto"
              >
                {tabs.map((tab) => {
                  const selected = activeTab === tab.key
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      id={`tab-${tab.key}`}
                      aria-selected={selected}
                      onClick={() => setActiveTab(tab.key)}
                      className="sg-tab"
                    >
                      {tab.label}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </header>

        <div className="px-4 sm:px-8 py-6">
          {error && (
            <div className="mb-5 rounded-md px-4 py-3 text-[13px] status-critical" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <p className="m-0 text-[15px] text-muted">Загрузка проектов...</p>
          ) : !selectedProject ? (
            <section className="max-w-[560px] bg-surface border border-line rounded-lg p-8 space-y-4">
              <h2 className="m-0 text-[18px] font-semibold">Рабочее пространство SpecGuard</h2>
              <p className="m-0 text-[15px] text-muted leading-relaxed">
                Загружайте спецификации и архитектурные документы, находите противоречия между
                файлами, применяйте предложенные правки в один клик и задавайте вопросы через
                RAG-чат с точными цитатами.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  className="sg-btn-primary"
                  onClick={() => setCreateOpen(true)}
                >
                  Создать первый проект
                </button>
                <button
                  type="button"
                  className="sg-btn-secondary"
                  disabled={demoLoading}
                  onClick={() => void handleCreateDemo()}
                >
                  {demoLoading ? 'Создание демо...' : 'Загрузить демо-проект'}
                </button>
              </div>
            </section>
          ) : (
            <div role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
              {activeTab === 'documents' && (
                <DocumentsTab
                  projectId={selectedProject.id}
                  documents={documents}
                  onRefresh={refreshActiveProject}
                />
              )}
              {activeTab === 'audit' && (
                <AuditTab
                  project={selectedProject}
                  requirements={requirements}
                  issues={issues}
                  onRefresh={refreshActiveProject}
                />
              )}
              {activeTab === 'chat' && (
                <ChatTab
                  projectId={selectedProject.id}
                  readyDocCount={selectedProject.ready_doc_count}
                />
              )}
              {activeTab === 'search' && (
                <SearchTab
                  projectId={selectedProject.id}
                  readyDocCount={selectedProject.ready_doc_count}
                />
              )}
            </div>
          )}
        </div>
      </main>

      <ModalDialog open={createOpen} title="Новый проект" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreateProject} className="space-y-4">
          <div>
            <label htmlFor="proj-name" className="block text-[13px] font-medium mb-1">
              Название
            </label>
            <input
              id="proj-name"
              type="text"
              required
              autoFocus
              className="sg-input"
              placeholder="Например: Платформа Archon"
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="proj-desc" className="block text-[13px] font-medium mb-1">
              Описание (необязательно)
            </label>
            <textarea
              id="proj-desc"
              rows={3}
              className="sg-input"
              placeholder="Краткий контекст по документам проекта"
              value={createDesc}
              onChange={(e) => setCreateDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="sg-btn-secondary"
              onClick={() => setCreateOpen(false)}
            >
              Отмена
            </button>
            <button type="submit" className="sg-btn-primary" disabled={creating}>
              {creating ? 'Создание...' : 'Создать'}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={deleteOpen} title="Удалить проект?" onClose={() => setDeleteOpen(false)}>
        <p className="m-0 mb-5 text-[15px] text-muted">
          Проект «{selectedProject?.name}», все его документы, требования, замечания и история чата
          будут удалены без возможности восстановления.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="sg-btn-secondary"
            autoFocus
            onClick={() => setDeleteOpen(false)}
          >
            Отмена
          </button>
          <button
            type="button"
            className="sg-btn-danger"
            disabled={deleting}
            onClick={() => void handleDeleteProject()}
          >
            {deleting ? 'Удаление...' : 'Удалить'}
          </button>
        </div>
      </ModalDialog>
    </div>
  )
}

export default App
