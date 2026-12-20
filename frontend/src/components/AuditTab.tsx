import { useEffect, useMemo, useState } from 'react'
import { Check, Loader2, Play, Plus, Search, Trash2, X } from 'lucide-react'
import { api } from '../api'
import {
  CATEGORY_LABELS,
  ISSUE_STATUS_LABELS,
  ISSUE_TYPE_LABELS,
  PRIORITY_LABELS,
  REQ_STATUS_LABELS,
  SEVERITY_LABELS,
} from '../labels'
import type {
  IssueItem,
  ProjectSummary,
  RequirementCategory,
  RequirementItem,
  RequirementPriority,
  RequirementStatus,
} from '../types'
import { ModalDialog } from './ModalDialog'

interface AuditTabProps {
  project: ProjectSummary
  requirements: RequirementItem[]
  issues: IssueItem[]
  onRefresh: () => Promise<void>
}

export function AuditTab({ project, requirements, issues, onRefresh }: AuditTabProps) {
  const [selectedReqId, setSelectedReqId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [onlyWithIssues, setOnlyWithIssues] = useState(false)
  const [reextract, setReextract] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busyIssueId, setBusyIssueId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [newText, setNewText] = useState('')
  const [newCat, setNewCat] = useState<RequirementCategory>('functional')
  const [newPrio, setNewPrio] = useState<RequirementPriority>('medium')
  const [newQuote, setNewQuote] = useState('')
  const [savingNew, setSavingNew] = useState(false)
  const [editingText, setEditingText] = useState('')
  const [editingStatus, setEditingStatus] = useState<RequirementStatus>('draft')
  const [savingEdit, setSavingEdit] = useState(false)

  useEffect(() => {
    if (project.analysis_status !== 'running') return
    const timer = window.setInterval(() => {
      void onRefresh()
    }, 2000)
    return () => window.clearInterval(timer)
  }, [project.analysis_status, onRefresh])

  const filteredReqs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return requirements.filter((r) => {
      if (categoryFilter && r.category !== categoryFilter) return false
      if (statusFilter && r.status !== statusFilter) return false
      if (onlyWithIssues && r.open_issues_count === 0) return false
      if (q && !r.text.toLowerCase().includes(q) && !r.code.toLowerCase().includes(q)) return false
      return true
    })
  }, [requirements, searchQuery, categoryFilter, statusFilter, onlyWithIssues])

  useEffect(() => {
    if (!selectedReqId && filteredReqs.length > 0) {
      setSelectedReqId(filteredReqs[0].id)
    } else if (selectedReqId && !requirements.some((r) => r.id === selectedReqId)) {
      setSelectedReqId(filteredReqs[0]?.id ?? null)
    }
  }, [filteredReqs, requirements, selectedReqId])

  const selectedReq = useMemo(
    () => requirements.find((r) => r.id === selectedReqId) ?? null,
    [requirements, selectedReqId]
  )

  useEffect(() => {
    if (selectedReq) {
      setEditingText(selectedReq.text)
      setEditingStatus(selectedReq.status)
    }
  }, [selectedReq?.id, selectedReq?.text, selectedReq?.status])

  const selectedIssues = useMemo(
    () => issues.filter((iss) => iss.requirement_id === selectedReqId),
    [issues, selectedReqId]
  )

  const handleAnalyze = async () => {
    setError(null)
    try {
      await api.startAnalysis(project.id, reextract)
      await onRefresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось запустить аудит')
    }
  }

  const handleApplyFix = async (issueId: string) => {
    setError(null)
    setBusyIssueId(issueId)
    try {
      await api.applyFix(issueId)
      await onRefresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось применить правку')
    } finally {
      setBusyIssueId(null)
    }
  }

  const handleDismissIssue = async (issueId: string) => {
    setError(null)
    setBusyIssueId(issueId)
    try {
      await api.updateIssueStatus(issueId, 'dismissed')
      await onRefresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось обновить статус замечания')
    } finally {
      setBusyIssueId(null)
    }
  }

  const handleSaveRequirement = async () => {
    if (!selectedReq || !editingText.trim()) return
    setSavingEdit(true)
    setError(null)
    try {
      await api.updateRequirement(selectedReq.id, {
        text: editingText.trim(),
        status: editingStatus,
      })
      await onRefresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить требование')
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDeleteRequirement = async () => {
    if (!selectedReq) return
    setError(null)
    try {
      await api.deleteRequirement(selectedReq.id)
      setSelectedReqId(null)
      await onRefresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить требование')
    }
  }

  const handleCreateRequirement = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newText.trim()) return
    setSavingNew(true)
    setError(null)
    try {
      const created = await api.createRequirement(project.id, {
        category: newCat,
        priority: newPrio,
        text: newText.trim(),
        source_quote: newQuote.trim() || undefined,
      })
      setNewText('')
      setNewQuote('')
      setCreateOpen(false)
      await onRefresh()
      setSelectedReqId(created.id)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось добавить требование')
    } finally {
      setSavingNew(false)
    }
  }

  const isRunning = project.analysis_status === 'running'
  const editDirty =
    selectedReq !== null &&
    (editingText.trim() !== selectedReq.text || editingStatus !== selectedReq.status)

  return (
    <div className="space-y-5">
      <section className="bg-surface border border-line rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            className="sg-btn-primary"
            disabled={isRunning || project.ready_doc_count === 0}
            onClick={() => void handleAnalyze()}
          >
            {isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            {isRunning ? 'Выполняется аудит...' : 'Запустить AI-аудит'}
          </button>

          <label className="inline-flex items-center gap-2 text-[13px] text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={reextract}
              onChange={(e) => setReextract(e.target.checked)}
              className="rounded border-line accent-[#1b4fd8]"
            />
            Переизвлечь требования из документов
          </label>
        </div>

        <button
          type="button"
          className="sg-btn-secondary"
          onClick={() => setCreateOpen(true)}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Добавить требование
        </button>

        {project.analysis_message && (
          <div
            className={`w-full pt-3 border-t border-line text-[13px] ${
              project.analysis_status === 'failed'
                ? 'text-[#b91c1c]'
                : project.analysis_status === 'running'
                  ? 'text-accent font-medium'
                  : 'text-muted'
            }`}
            role="status"
          >
            {project.analysis_message}
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-md px-4 py-2.5 text-[13px] status-critical" role="alert">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(320px,42%)_minmax(0,1fr)] gap-6 items-start">
        <section className="bg-surface border border-line rounded-lg overflow-hidden">
          <div className="px-4 py-3.5 border-b border-line space-y-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                className="sg-input pl-9"
                placeholder="Поиск по коду или тексту..."
                aria-label="Поиск требований"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                className="sg-input"
                aria-label="Категория"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="">Все категории</option>
                <option value="functional">Функциональное</option>
                <option value="non_functional">Нефункциональное</option>
                <option value="constraint">Ограничение</option>
                <option value="business">Бизнес-правило</option>
              </select>

              <select
                className="sg-input"
                aria-label="Статус требования"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">Все статусы</option>
                <option value="needs_fix">Нужна правка</option>
                <option value="approved">Согласовано</option>
                <option value="draft">Черновик</option>
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-[13px] text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={onlyWithIssues}
                onChange={(e) => setOnlyWithIssues(e.target.checked)}
                className="rounded border-line accent-[#1b4fd8]"
              />
              Только с открытыми замечаниями
            </label>
          </div>

          <div className="max-h-[640px] overflow-y-auto divide-y divide-line">
            {filteredReqs.length === 0 ? (
              <div className="px-5 py-8 text-[15px] text-muted">
                {requirements.length === 0
                  ? 'Требований пока нет. Загрузите документы и нажмите «Запустить AI-аудит».'
                  : 'По выбранным фильтрам требования не найдены.'}
              </div>
            ) : (
              filteredReqs.map((req) => {
                const active = req.id === selectedReqId
                return (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => setSelectedReqId(req.id)}
                    className={`w-full text-left px-4 py-3.5 transition-[background-color] duration-150 ${
                      active ? 'bg-subtle' : 'bg-surface hover:bg-page'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono text-[13px] font-medium text-accent">
                        {req.code}
                      </span>
                      <span className="flex items-center gap-2 text-[13px]">
                        {req.open_issues_count > 0 && (
                          <span className="rounded px-1.5 py-0.5 font-medium tabular-nums status-critical">
                            {req.open_issues_count} замеч.
                          </span>
                        )}
                        <span
                          className={
                            req.status === 'approved'
                              ? 'text-[#047857] font-medium'
                              : req.status === 'needs_fix'
                                ? 'text-[#b45309] font-medium'
                                : 'text-muted'
                          }
                        >
                          {REQ_STATUS_LABELS[req.status]}
                        </span>
                      </span>
                    </div>
                    <p className="m-0 text-[15px] text-ink leading-snug line-clamp-2">{req.text}</p>
                    <div className="mt-1.5 text-[13px] text-muted">
                      {CATEGORY_LABELS[req.category]}, приоритет: {PRIORITY_LABELS[req.priority].toLowerCase()}
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </section>

        <section className="bg-surface border border-line rounded-lg overflow-hidden">
          {!selectedReq ? (
            <div className="px-6 py-10 text-[15px] text-muted">
              Выберите требование в списке слева, чтобы отредактировать формулировку и разобрать
              замечания аудита.
            </div>
          ) : (
            <div className="divide-y divide-line">
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="m-0 text-[18px] font-semibold flex items-center gap-2.5">
                      <span className="font-mono text-accent">{selectedReq.code}</span>
                      <span>{CATEGORY_LABELS[selectedReq.category]}</span>
                    </h2>
                    <div className="mt-1 text-[13px] text-muted">
                      Приоритет: {PRIORITY_LABELS[selectedReq.priority].toLowerCase()}
                      {selectedReq.document_filename
                        ? `, источник: ${selectedReq.document_filename}`
                        : ', добавлено вручную'}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDeleteRequirement()}
                    aria-label="Удалить требование"
                    className="rounded p-1.5 text-muted hover:bg-[#fef2f2] hover:text-[#b91c1c]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="edit-req-text"
                    className="block text-[13px] font-medium text-muted mb-1"
                  >
                    Формулировка требования
                  </label>
                  <textarea
                    id="edit-req-text"
                    rows={3}
                    className="sg-input text-[15px] leading-relaxed"
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
                  />
                </div>

                {selectedReq.source_quote && (
                  <blockquote className="m-0 border-l-2 border-border pl-3 text-[13px] text-muted leading-relaxed">
                    «{selectedReq.source_quote}»
                  </blockquote>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <label htmlFor="edit-req-status" className="text-[13px] text-muted">
                      Статус:
                    </label>
                    <select
                      id="edit-req-status"
                      className="sg-input w-auto"
                      value={editingStatus}
                      onChange={(e) => setEditingStatus(e.target.value as RequirementStatus)}
                    >
                      <option value="draft">Черновик</option>
                      <option value="needs_fix">Нужна правка</option>
                      <option value="approved">Согласовано</option>
                    </select>
                  </div>

                  {editDirty && (
                    <button
                      type="button"
                      className="sg-btn-primary"
                      disabled={savingEdit}
                      onClick={() => void handleSaveRequirement()}
                    >
                      {savingEdit ? 'Сохранение...' : 'Сохранить изменения'}
                    </button>
                  )}
                </div>
              </div>

              <div className="p-5">
                <h3 className="m-0 mb-3 text-[15px] font-semibold text-ink">
                  Замечания аудита ({selectedIssues.length})
                </h3>

                {selectedIssues.length === 0 ? (
                  <p className="m-0 text-[15px] text-muted">
                    Для этого требования замечаний не обнаружено.
                  </p>
                ) : (
                  <div className="divide-y divide-line">
                    {selectedIssues.map((iss) => {
                      const sevClass =
                        iss.severity === 'critical'
                          ? 'status-critical'
                          : iss.severity === 'warning'
                            ? 'status-warning'
                            : 'bg-subtle text-ink'
                      const isOpen = iss.status === 'open'

                      return (
                        <article key={iss.id} className="py-4 first:pt-1 last:pb-1 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-[13px]">
                              <span className={`rounded px-2 py-0.5 font-medium ${sevClass}`}>
                                {SEVERITY_LABELS[iss.severity]}
                              </span>
                              <span className="font-semibold text-ink">
                                {ISSUE_TYPE_LABELS[iss.issue_type]}
                              </span>
                              {iss.conflicting_requirement_code && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (iss.conflicting_requirement_id) {
                                      setSelectedReqId(iss.conflicting_requirement_id)
                                    }
                                  }}
                                  className="font-mono text-accent underline underline-offset-2"
                                >
                                  с {iss.conflicting_requirement_code}
                                </button>
                              )}
                            </div>

                            <span
                              className={`text-[13px] font-medium ${
                                iss.status === 'resolved'
                                  ? 'text-[#047857]'
                                  : iss.status === 'dismissed'
                                    ? 'text-muted'
                                    : 'text-[#b45309]'
                              }`}
                            >
                              {ISSUE_STATUS_LABELS[iss.status]}
                            </span>
                          </div>

                          <p className="m-0 text-[15px] text-ink leading-relaxed max-w-[65ch]">
                            {iss.explanation}
                          </p>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                            <div className="rounded-md bg-[#fef2f2] p-3">
                              <div className="text-[13px] font-semibold text-[#b91c1c] mb-1">
                                Текущая формулировка
                              </div>
                              <div className="text-[13px] text-ink leading-relaxed">
                                {iss.requirement_text}
                              </div>
                            </div>

                            <div className="rounded-md bg-[#ecfdf5] p-3">
                              <div className="text-[13px] font-semibold text-[#047857] mb-1">
                                Предложение
                              </div>
                              <div className="text-[13px] text-ink leading-relaxed">
                                {iss.suggested_fix}
                              </div>
                            </div>
                          </div>

                          {isOpen && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                className="sg-btn-primary"
                                disabled={busyIssueId === iss.id}
                                onClick={() => void handleApplyFix(iss.id)}
                              >
                                <Check className="h-4 w-4" aria-hidden="true" />
                                Применить правку
                              </button>
                              <button
                                type="button"
                                className="sg-btn-secondary"
                                disabled={busyIssueId === iss.id}
                                onClick={() => void handleDismissIssue(iss.id)}
                              >
                                <X className="h-4 w-4" aria-hidden="true" />
                                Отклонить
                              </button>
                            </div>
                          )}
                        </article>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      <ModalDialog
        open={createOpen}
        title="Новое требование"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateRequirement} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-req-cat" className="block text-[13px] font-medium mb-1">
                Категория
              </label>
              <select
                id="new-req-cat"
                className="sg-input"
                value={newCat}
                onChange={(e) => setNewCat(e.target.value as RequirementCategory)}
              >
                <option value="functional">Функциональное</option>
                <option value="non_functional">Нефункциональное</option>
                <option value="constraint">Ограничение</option>
                <option value="business">Бизнес-правило</option>
              </select>
            </div>
            <div>
              <label htmlFor="new-req-prio" className="block text-[13px] font-medium mb-1">
                Приоритет
              </label>
              <select
                id="new-req-prio"
                className="sg-input"
                value={newPrio}
                onChange={(e) => setNewPrio(e.target.value as RequirementPriority)}
              >
                <option value="high">Высокий</option>
                <option value="medium">Средний</option>
                <option value="low">Низкий</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="new-req-text" className="block text-[13px] font-medium mb-1">
              Текст требования
            </label>
            <textarea
              id="new-req-text"
              rows={4}
              required
              autoFocus
              className="sg-input"
              placeholder="Опишите требование проверяемо и однозначно..."
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="new-req-quote" className="block text-[13px] font-medium mb-1">
              Цитата из источника (необязательно)
            </label>
            <input
              id="new-req-quote"
              type="text"
              className="sg-input"
              value={newQuote}
              onChange={(e) => setNewQuote(e.target.value)}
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
            <button type="submit" className="sg-btn-primary" disabled={savingNew}>
              {savingNew ? 'Сохранение...' : 'Сохранить'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  )
}
