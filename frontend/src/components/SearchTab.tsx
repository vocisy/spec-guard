import { useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { api } from '../api'
import type { SearchResultItem } from '../types'

interface SearchTabProps {
  projectId: string
  readyDocCount: number
}

export function SearchTab({ projectId, readyDocCount }: SearchTabProps) {
  const [query, setQuery] = useState('')
  const [topK, setTopK] = useState(6)
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<SearchResultItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!query.trim()) return
    setError(null)
    setLoading(true)
    try {
      const res = await api.search(projectId, query.trim(), topK)
      setResults(res.results)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка семантического поиска')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-5 max-w-[960px]">
      <section className="bg-surface border border-line rounded-lg p-5">
        <h2 className="m-0 mb-3 text-[18px] font-semibold">Векторный поиск по базе проекта</h2>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                className="sg-input pl-9 text-[15px]"
                placeholder="Например: изоляция тенантов в PostgreSQL"
                disabled={readyDocCount === 0}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Поисковый запрос"
              />
            </div>
            <button
              type="submit"
              className="sg-btn-primary shrink-0"
              disabled={readyDocCount === 0 || loading || !query.trim()}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Найти
            </button>
          </div>

          <div className="flex items-center gap-3 text-[13px] text-muted">
            <label htmlFor="topk-range" className="tabular-nums">
              Число фрагментов: {topK}
            </label>
            <input
              id="topk-range"
              type="range"
              min={3}
              max={15}
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="w-40 accent-[#1b4fd8]"
            />
          </div>
        </form>

        {error && (
          <div className="mt-3 rounded px-3 py-2 text-[13px] status-critical" role="alert">
            {error}
          </div>
        )}
      </section>

      {results !== null && (
        <section className="bg-surface border border-line rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line">
            <h2 className="m-0 text-[18px] font-semibold">
              Найденные фрагменты ({results.length})
            </h2>
          </div>
          {results.length === 0 ? (
            <div className="px-5 py-8 text-[15px] text-muted">
              Подходящих фрагментов не найдено.
            </div>
          ) : (
            <ol className="m-0 p-0 list-none divide-y divide-line">
              {results.map((item) => {
                const pct = Math.round(item.similarity * 100)
                return (
                  <li key={item.chunk_id} className="p-5 space-y-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <div className="text-[15px] font-semibold text-ink">
                        {item.filename}
                        {item.section_title ? (
                          <span className="font-normal text-muted">, {item.section_title}</span>
                        ) : null}
                      </div>
                      <div className="font-mono text-[13px] text-accent tabular-nums">
                        Чанк #{item.chunk_index}, {pct}%
                      </div>
                    </div>

                    <div className="h-1.5 w-full rounded bg-subtle overflow-hidden">
                      <div
                        className="h-full bg-accent transition-[width] duration-200"
                        style={{ width: `${Math.max(2, pct)}%` }}
                      />
                    </div>

                    <p className="m-0 text-[13px] text-ink whitespace-pre-wrap leading-relaxed max-w-[75ch]">
                      {item.content}
                    </p>
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      )}
    </div>
  )
}
