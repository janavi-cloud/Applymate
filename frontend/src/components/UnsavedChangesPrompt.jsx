import { TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'

/**
 * Shown when the user tries to leave a page with unsaved changes. Focus moves
 * to "Stay on this page" so pressing Enter never discards anything.
 */
export default function UnsavedChangesPrompt({ onStay, onLeave }) {
  const titleId = useId()
  const textId = useId()
  const stayButton = useRef(null)

  useEffect(() => {
    stayButton.current?.focus()
  }, [])

  return (
    <div
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={textId}
      className="sticky top-2 z-20 mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 shadow-md"
    >
      <div className="flex items-start gap-2">
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-700" />
        <div>
          <p id={titleId} className="text-sm font-semibold text-amber-900">
            You have unsaved changes.
          </p>
          <p id={textId} className="text-sm text-amber-900">
            Leave without saving them?
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          ref={stayButton}
          onClick={onStay}
          className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          Stay on this page
        </button>
        <button
          type="button"
          onClick={onLeave}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          Leave without saving
        </button>
      </div>
    </div>
  )
}
