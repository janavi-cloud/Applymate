import { useEffect, useId, useRef } from 'react'

/**
 * An inline question with a confirm and a cancel button (modal dialogs come
 * with Phase 9). Focus moves to the safe choice (cancel) when it appears.
 */
export default function ConfirmInline({
  question,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  busy = false,
  tone = 'danger',
}) {
  const questionId = useId()
  const cancelButton = useRef(null)

  useEffect(() => {
    cancelButton.current?.focus()
  }, [])

  const confirmClasses =
    tone === 'danger'
      ? 'bg-rose-600 text-white hover:bg-rose-500 focus-visible:outline-rose-600'
      : 'bg-indigo-600 text-white hover:bg-indigo-500 focus-visible:outline-indigo-600'

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2"
    >
      <p id={questionId} className="text-sm text-amber-900">
        {question}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          ref={cancelButton}
          onClick={onCancel}
          disabled={busy}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          aria-busy={busy || undefined}
          className={`rounded-md px-3 py-1.5 text-sm font-medium shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 ${confirmClasses}`}
        >
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </div>
  )
}
