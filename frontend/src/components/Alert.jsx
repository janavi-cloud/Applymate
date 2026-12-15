import { AlertCircle, CheckCircle2, Info } from 'lucide-react'

const TONES = {
  error: { Icon: AlertCircle, classes: 'border-rose-200 bg-rose-50 text-rose-800', role: 'alert' },
  success: { Icon: CheckCircle2, classes: 'border-emerald-200 bg-emerald-50 text-emerald-800', role: 'status' },
  info: { Icon: Info, classes: 'border-indigo-200 bg-indigo-50 text-indigo-900', role: 'status' },
}

/** A message box. Errors are announced immediately (role="alert"). */
export default function Alert({ tone = 'info', children, className = '' }) {
  const { Icon, classes, role } = TONES[tone] ?? TONES.info
  return (
    <div role={role} className={`flex gap-2 rounded-md border px-3 py-2 text-sm ${classes} ${className}`}>
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 space-y-2">{children}</div>
    </div>
  )
}
