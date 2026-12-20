import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface ModalDialogProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}

export function ModalDialog({ open, title, onClose, children }: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      className="sg-dialog"
      aria-labelledby={titleId}
      onClose={() => {
        if (ref.current) ref.current.returnValue = ''
        onClose()
      }}
      onClick={(e) => {
        const dialog = ref.current
        if (!dialog) return
        const rect = dialog.getBoundingClientRect()
        const outside =
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        if (outside) dialog.close()
      }}
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h1 id={titleId} className="m-0 text-[18px] font-semibold">
          {title}
        </h1>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          aria-label="Закрыть окно"
          className="rounded p-1 text-muted hover:bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="px-5 py-4">{children}</div>
    </dialog>
  )
}
