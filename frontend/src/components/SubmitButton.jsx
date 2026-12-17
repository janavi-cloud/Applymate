import { Loader2 } from 'lucide-react'

/**
 * A primary submit button that shows a spinner and blocks double submits while busy.
 * Full width by default (sign-in pages); `fullWidth={false}` for inline Save buttons.
 */
export default function SubmitButton({ busy = false, busyLabel, disabled = false, fullWidth = true, children }) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      className={`inline-flex ${fullWidth ? 'w-full' : ''} items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60`}
    >
      {busy && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
      {busy ? (busyLabel ?? children) : children}
    </button>
  )
}
