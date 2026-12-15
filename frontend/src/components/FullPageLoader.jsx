import { Loader2 } from 'lucide-react'

export default function FullPageLoader({ label = 'Loading…' }) {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center gap-3 text-sm text-slate-600">
      <Loader2 aria-hidden="true" className="size-5 animate-spin text-indigo-600" />
      {label}
    </div>
  )
}
