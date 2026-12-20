import { useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { Loader2, Send, Trash2 } from 'lucide-react'
import { api } from '../api'
import type { ChatMessage, Citation } from '../types'

interface ChatTabProps {
  projectId: string
  readyDocCount: number
}

const STARTER_QUESTIONS = [
  'Какие главные архитектурные решения зафиксированы в документах?',
  'Есть ли противоречия между разными документами проекта?',
  'Как устроено хранение данных и изоляция доступа?',
]

export function ChatTab({ projectId, readyDocCount }: ChatTabProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeCitation, setActiveCitation] = useState<Citation | null>(null)

  useEffect(() => {
    setLoading(true)
    setActiveCitation(null)
    api
      .getChatHistory(projectId)
      .then((rows) => setMessages(rows))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Не удалось загрузить историю чата')
      )
      .finally(() => setLoading(false))
  }, [projectId])

  const sendQuestion = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || sending) return
    setError(null)
    setSending(true)
    setInput('')

    const optimistic: ChatMessage = {
      id: `tmp-${Date.now()}`,
      project_id: projectId,
      role: 'user',
      content: trimmed,
      citations: [],
      created_at: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, optimistic])

    try {
      const reply = await api.sendChatMessage(projectId, trimmed, 5)
      setMessages((prev) => [...prev, reply])
      if (reply.citations.length > 0) {
        setActiveCitation(reply.citations[0])
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка ответа RAG-ассистента')
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id))
    } finally {
      setSending(false)
    }
  }

  const handleClear = async () => {
    try {
      await api.clearChatHistory(projectId)
      setMessages([])
      setActiveCitation(null)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось очистить историю')
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
      <section className="bg-surface border border-line rounded-lg flex flex-col min-h-[540px] max-h-[720px]">
        <div className="px-5 py-3.5 border-b border-line flex items-center justify-between gap-3">
          <h2 className="m-0 text-[18px] font-semibold">Диалог по документам</h2>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClear()}
              className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-[#b91c1c]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Очистить
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {loading ? (
            <p className="m-0 text-[15px] text-muted">Загрузка истории...</p>
          ) : messages.length === 0 ? (
            <div className="space-y-4">
              <p className="m-0 text-[15px] text-muted max-w-[60ch]">
                Задайте вопрос по базе знаний проекта. Ответ формируется по найденным фрагментам в
                pgvector с прямыми ссылками на источники.
              </p>
              {readyDocCount > 0 && (
                <div className="flex flex-col items-start gap-2">
                  {STARTER_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendQuestion(q)}
                      className="text-left text-[13px] font-medium text-accent hover:underline underline-offset-2"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === 'user'
                    ? 'ml-auto max-w-[82%] rounded-lg bg-subtle px-4 py-3 text-[15px] text-ink'
                    : 'max-w-[92%] space-y-2.5'
                }
              >
                {msg.role === 'user' ? (
                  <p className="m-0 whitespace-pre-wrap">{msg.content}</p>
                ) : (
                  <>
                    <div className="sg-markdown text-ink">
                      <ReactMarkdown>{msg.content}</ReactMarkdown>
                    </div>
                    {msg.citations.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {msg.citations.map((cit, idx) => {
                          const active = activeCitation?.chunk_id === cit.chunk_id
                          return (
                            <button
                              key={`${msg.id}-${cit.chunk_id}`}
                              type="button"
                              onClick={() => setActiveCitation(cit)}
                              className={`rounded border px-2.5 py-1 text-[13px] font-mono tabular-nums transition-[background-color,border-color,color] duration-150 ${
                                active
                                  ? 'border-accent bg-[#eef2ff] text-accent'
                                  : 'border-line bg-page text-muted hover:text-ink hover:border-[#b7c3d3]'
                              }`}
                            >
                              [{idx + 1}] {cit.filename} #{cit.chunk_index} ({Math.round(cit.score * 100)}%)
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="inline-flex items-center gap-2 text-[13px] text-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
              Поиск фрагментов и генерация ответа...
            </div>
          )}
        </div>

        {error && (
          <div className="mx-5 mb-2 rounded px-3 py-2 text-[13px] status-critical" role="alert">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void sendQuestion(input)
          }}
          className="border-t border-line px-4 py-3 flex items-center gap-2"
        >
          <input
            type="text"
            className="sg-input"
            placeholder={
              readyDocCount === 0
                ? 'Сначала загрузите документы...'
                : 'Спросите про требования, ограничения или конфликты...'
            }
            disabled={readyDocCount === 0 || sending}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            aria-label="Вопрос к ассистенту"
          />
          <button
            type="submit"
            className="sg-btn-primary shrink-0"
            disabled={readyDocCount === 0 || sending || !input.trim()}
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Спросить
          </button>
        </form>
      </section>

      <section className="bg-surface border border-line rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-line">
          <h2 className="m-0 text-[18px] font-semibold">Источник цитаты</h2>
        </div>
        <div className="p-5">
          {!activeCitation ? (
            <p className="m-0 text-[15px] text-muted">
              Нажмите на любую ссылку под ответом ассистента, чтобы увидеть точный фрагмент
              документа.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="pb-3 border-b border-line">
                <div className="text-[15px] font-semibold text-ink">{activeCitation.filename}</div>
                <div className="mt-1 text-[13px] text-muted tabular-nums">
                  <span className="font-mono text-accent">Чанк #{activeCitation.chunk_index}</span>
                  {activeCitation.section_title ? `, ${activeCitation.section_title}` : ''},
                  сходство {Math.round(activeCitation.score * 100)}%
                </div>
              </div>
              <p className="m-0 text-[13px] text-ink whitespace-pre-wrap leading-relaxed">
                {activeCitation.snippet}
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
