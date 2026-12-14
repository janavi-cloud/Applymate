import { CheckCircle2, XCircle } from 'lucide-react'

export default function StatusRow({ label, ok, detail }) {
  const Icon = ok ? CheckCircle2 : XCircle
  return (
    <li className="flex items-start gap-3 py-3">
      <Icon
        aria-hidden="true"
        className={`mt-0.5 size-5 shrink-0 ${ok ? 'text-emerald-600' : 'text-rose-600'}`}
      />
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">
          {label}
          <span className="sr-only">{ok ? ' (passing)' : ' (failing)'}</span>
        </p>
        <p className="break-words text-sm text-slate-600">{detail}</p>
      </div>
    </li>
  )
}
