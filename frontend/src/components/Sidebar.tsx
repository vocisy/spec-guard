import { FilePlus2, FolderOpen, Layers, X } from 'lucide-react'
import type { ProjectSummary } from '../types'

interface SidebarProps {
  projects: ProjectSummary[]
  selectedId: string | null
  onSelect: (id: string) => void
  onOpenCreate: () => void
  onCreateDemo: () => void
  demoLoading: boolean
  mobileOpen: boolean
  onCloseMobile: () => void
}

export function Sidebar({
  projects,
  selectedId,
  onSelect,
  onOpenCreate,
  onCreateDemo,
  demoLoading,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const content = (
    <div className="flex h-full flex-col bg-surface border-r border-line">
      <div className="flex items-center justify-between px-5 py-4 border-b border-line">
        <div className="flex items-center gap-2.5">
          <Layers className="h-5 w-5 text-accent" aria-hidden="true" />
          <span className="text-[20px] font-bold tracking-[-0.03em] text-ink">SpecGuard</span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Закрыть список проектов"
          className="lg:hidden rounded p-1 text-muted hover:bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-4 py-4 border-b border-line flex flex-col gap-2">
        <button type="button" className="sg-btn-primary w-full" onClick={onOpenCreate}>
          <FilePlus2 className="h-4 w-4" aria-hidden="true" />
          Новый проект
        </button>
        <button
          type="button"
          className="sg-btn-secondary w-full"
          onClick={onCreateDemo}
          disabled={demoLoading}
        >
          {demoLoading ? 'Создание демо...' : 'Загрузить демо-проект'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-3">
        <h2 className="px-3 pb-2 text-[13px] font-semibold text-muted m-0">Проекты</h2>
        {projects.length === 0 ? (
          <div className="px-3 py-6 text-[13px] text-muted">
            Пока нет проектов. Создайте новый или загрузите демо с конфликтующими требованиями.
          </div>
        ) : (
          <nav aria-label="Проекты">
            <ul className="m-0 list-none p-0 space-y-1">
              {projects.map((p) => {
                const active = p.id === selectedId
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(p.id)
                        onCloseMobile()
                      }}
                      className={`w-full text-left rounded-md px-3 py-2.5 transition-[background-color,color] duration-150 ${
                        active ? 'bg-subtle text-ink' : 'bg-transparent text-ink hover:bg-page'
                      }`}
                      aria-current={active ? 'page' : undefined}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex items-center gap-2 text-[15px] font-medium leading-snug line-clamp-2">
                          <FolderOpen
                            className={`h-4 w-4 shrink-0 ${active ? 'text-accent' : 'text-muted'}`}
                            aria-hidden="true"
                          />
                          {p.name}
                        </span>
                        <span
                          className={`text-[13px] font-semibold tabular-nums shrink-0 ${
                            p.health_score === null
                              ? 'text-muted'
                              : p.health_score >= 80
                                ? 'text-[#047857]'
                                : p.health_score >= 55
                                  ? 'text-[#b45309]'
                                  : 'text-[#b91c1c]'
                          }`}
                          title="Индекс здоровья спецификации"
                        >
                          {p.health_score !== null ? `${p.health_score}%` : 'нет'}
                        </span>
                      </div>
                      <div className="mt-1 pl-6 text-[13px] text-muted tabular-nums">
                        {p.doc_count} док., {p.req_count} треб.
                        {p.open_issues_count > 0 ? `, ${p.open_issues_count} замеч.` : ''}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>
        )}
      </div>
    </div>
  )

  return (
    <>
      <aside className="hidden lg:block w-[276px] shrink-0 h-screen sticky top-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/35" onClick={onCloseMobile} />
          <aside className="relative z-50 w-[280px] max-w-[85vw] h-full">{content}</aside>
        </div>
      )}
    </>
  )
}
