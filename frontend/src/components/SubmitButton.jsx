import { Loader2 } from 'lucide-react'

/** A full-width primary button that shows a spinner and blocks double submits while busy. */
export default function SubmitButton({ busy = false, busyLabel, disabled = false, children }) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
      {busy ? (busyLabel ?? children) : children}
    </button>
  )
}
