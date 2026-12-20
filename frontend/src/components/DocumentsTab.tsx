import { useEffect, useRef, useState } from 'react'
import { FileText, Loader2, Trash2, UploadCloud } from 'lucide-react'
import { api } from '../api'
import { DOC_STATUS_LABELS, formatChars } from '../labels'
import type { DocumentDetail, DocumentItem } from '../types'

interface DocumentsTabProps {
  projectId: string
  documents: DocumentItem[]
  onRefresh: () => Promise<void>
}

export function DocumentsTab({ projectId, documents, onRefresh }: DocumentsTabProps) {
  const [mode, setMode] = useState<'file' | 'text'>('file')
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [textName, setTextName] = useState('')
  const [textContent, setTextContent] = useState('')
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null)
  const [docDetail, setDocDetail] = useState<DocumentDetail | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const hasPending = documents.some((d) => d.status === 'pending' || d.status === 'processing')
    if (!hasPending) return
    const timer = window.setInterval(() => {
      void onRefresh()
    }, 2000)
    return () => window.clearInterval(timer)
  }, [documents, onRefresh])

  useEffect(() => {
    if (!selectedDocId) {
      setDocDetail(null)
      return
    }
    const target = documents.find((d) => d.id === selectedDocId)
    if (!target) {
      setSelectedDocId(null)
      setDocDetail(null)
      return
    }
    if (target.status !== 'ready') {
      setDocDetail(null)
      return
    }
    setLoadingDetail(true)
    api
      .getDocument(selectedDocId)
      .then((detail) => setDocDetail(detail))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Не удалось загрузить фрагменты'))
      .finally(() => setLoadingDetail(false))
  }, [selectedDocId, documents])

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList)
    if (!files.length) return
    setError(null)
    setUploading(true)
    try {
      await api.uploadDocuments(projectId, files)
      await onRefresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки файлов')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!textName.trim() || !textContent.trim()) {
      setError('Укажите имя документа и вставьте текст спецификации.')
      return
    }
    setError(null)
    setUploading(true)
    try {
      await api.uploadTextDocument(projectId, textName.trim(), textContent.trim())
      setTextName('')
      setTextContent('')
      await onRefresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения текста')
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = async (docId: string) => {
    try {
      await api.deleteDocument(docId)
      if (selectedDocId === docId) setSelectedDocId(null)
      await onRefresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить документ')
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(340px,42%)] gap-6 items-start">
      <div className="space-y-6">
        <section className="bg-surface border border-line rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="m-0 text-[18px] font-semibold">Загрузка документов</h2>
            <div className="sg-segmented" role="radiogroup" aria-label="Способ добавления">
              <label>
                <input
                  type="radio"
                  name="upload-mode"
                  checked={mode === 'file'}
                  onChange={() => setMode('file')}
                />
                <span>Файлы</span>
              </label>
              <label>
                <input
                  type="radio"
                  name="upload-mode"
                  checked={mode === 'text'}
                  onChange={() => setMode('text')}
                />
                <span>Вставить текст</span>
              </label>
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-md px-3.5 py-2.5 text-[13px] status-critical" role="alert">
              {error}
            </div>
          )}

          {mode === 'file' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                void handleFiles(e.dataTransfer.files)
              }}
              className={`rounded-md border border-dashed px-6 py-8 text-center transition-[border-color,background-color] duration-150 ${
                dragging ? 'border-accent bg-[#eef2ff]' : 'border-line bg-page'
              }`}
            >
              <UploadCloud className="mx-auto h-7 w-7 text-accent mb-2" aria-hidden="true" />
              <p className="m-0 text-[15px] text-ink font-medium">
                Перетащите файлы Markdown, TXT или PDF сюда
              </p>
              <p className="mt-1 mb-4 text-[13px] text-muted">
                Документы автоматически разбиваются на фрагменты и векторизуются моделью embeddinggemma-2
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".md,.markdown,.txt,.pdf"
                className="sr-only"
                id="sg-file-upload"
                onChange={(e) => {
                  if (e.target.files) void handleFiles(e.target.files)
                }}
              />
              <button
                type="button"
                className="sg-btn-primary"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? 'Загрузка...' : 'Выбрать файлы'}
              </button>
            </div>
          ) : (
            <form onSubmit={handlePasteSubmit} className="space-y-3">
              <div>
                <label htmlFor="doc-name" className="block text-[13px] font-medium text-ink mb-1">
                  Имя файла
                </label>
                <input
                  id="doc-name"
                  type="text"
                  className="sg-input"
                  placeholder="api_specification.md"
                  value={textName}
                  onChange={(e) => setTextName(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="doc-content" className="block text-[13px] font-medium text-ink mb-1">
                  Текст спецификации
                </label>
                <textarea
                  id="doc-content"
                  rows={6}
                  className="sg-input font-mono"
                  placeholder="# Требования к сервису..."
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                />
              </div>
              <button type="submit" className="sg-btn-primary" disabled={uploading}>
                {uploading ? 'Сохранение...' : 'Добавить документ'}
              </button>
            </form>
          )}
        </section>

        <section className="bg-surface border border-line rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line">
            <h2 className="m-0 text-[18px] font-semibold">Файлы проекта</h2>
          </div>
          {documents.length === 0 ? (
            <div className="px-5 py-8 text-[15px] text-muted">
              Документы еще не загружены. Добавьте файлы выше, чтобы запустить индексацию и аудит.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-line bg-page text-[13px] font-semibold text-muted">
                    <th className="py-2.5 px-5 font-semibold">Документ</th>
                    <th className="py-2.5 px-3 font-semibold">Статус</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Чанки</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Размер</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Действие</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {documents.map((doc) => {
                    const isSelected = doc.id === selectedDocId
                    return (
                      <tr
                        key={doc.id}
                        className={`transition-[background-color] duration-150 ${
                          isSelected ? 'bg-subtle' : 'hover:bg-page'
                        }`}
                      >
                        <td className="py-3 px-5">
                          <button
                            type="button"
                            onClick={() => setSelectedDocId(doc.id)}
                            className="flex items-center gap-2 text-left text-[15px] font-medium text-ink hover:text-accent"
                          >
                            <FileText className="h-4 w-4 text-muted shrink-0" aria-hidden="true" />
                            <span>{doc.filename}</span>
                          </button>
                          {doc.error_message && (
                            <p className="m-0 mt-1 text-[13px] text-[#b91c1c]">
                              {doc.error_message}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[13px] whitespace-nowrap">
                          {doc.status === 'ready' ? (
                            <span className="inline-block rounded px-2 py-0.5 font-medium status-ok">
                              {DOC_STATUS_LABELS[doc.status]}
                            </span>
                          ) : doc.status === 'failed' ? (
                            <span className="inline-block rounded px-2 py-0.5 font-medium status-critical">
                              {DOC_STATUS_LABELS[doc.status]}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-muted font-medium">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              {DOC_STATUS_LABELS[doc.status] || doc.status}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[13px] text-muted text-right tabular-nums whitespace-nowrap">
                          {doc.chunk_count}
                        </td>
                        <td className="py-3 px-3 text-[13px] text-muted text-right tabular-nums whitespace-nowrap">
                          {formatChars(doc.char_count)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void handleDelete(doc.id)}
                            aria-label={`Удалить ${doc.filename}`}
                            className="rounded p-1.5 text-muted hover:bg-[#fef2f2] hover:text-[#b91c1c]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="bg-surface border border-line rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-line">
          <h2 className="m-0 text-[18px] font-semibold">Инспектор фрагментов</h2>
        </div>
        <div className="p-5 max-h-[640px] overflow-y-auto">
          {!selectedDocId ? (
            <p className="m-0 text-[15px] text-muted">
              Выберите готовый документ в таблице слева, чтобы посмотреть нарезанные чанки, которые
              участвуют в векторном поиске и аудите.
            </p>
          ) : loadingDetail ? (
            <p className="m-0 text-[15px] text-muted">Загрузка фрагментов...</p>
          ) : !docDetail ? (
            <p className="m-0 text-[15px] text-muted">
              Документ еще обрабатывается или завершился с ошибкой.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="pb-3 border-b border-line">
                <div className="text-[15px] font-semibold text-ink">{docDetail.filename}</div>
                <div className="text-[13px] text-muted tabular-nums">
                  {docDetail.chunks.length} фрагментов, {formatChars(docDetail.char_count)}
                </div>
              </div>
              <ol className="m-0 p-0 list-none divide-y divide-line">
                {docDetail.chunks.map((chunk) => (
                  <li key={chunk.id} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <span className="font-mono text-[13px] text-accent font-medium">
                        Чанк #{chunk.chunk_index}
                      </span>
                      {chunk.section_title && (
                        <span className="text-[13px] text-muted truncate">
                          {chunk.section_title}
                        </span>
                      )}
                    </div>
                    <p className="m-0 text-[13px] text-ink whitespace-pre-wrap leading-relaxed">
                      {chunk.content}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
