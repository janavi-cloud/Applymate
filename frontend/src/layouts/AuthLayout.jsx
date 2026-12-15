import { BriefcaseBusiness } from 'lucide-react'
import { Link } from 'react-router'
import Alert from '../components/Alert'
import { useAuth } from '../hooks/useAuth'

/** Centred card used by the sign-in pages. */
export default function AuthLayout({ title, subtitle, children, footer }) {
  const { status } = useAuth()

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <BriefcaseBusiness aria-hidden="true" className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-tight">ApplyMate AI</span>
        </div>
        <section className="rounded-xl border border-slate-200 bg-white px-6 py-8 shadow-sm sm:px-8">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
          <div className="mt-6">{status === 'unconfigured' ? <NotConfigured /> : children}</div>
        </section>
        {footer && <div className="mt-6 text-center text-sm text-slate-600">{footer}</div>}
      </div>
    </main>
  )
}

function NotConfigured() {
  if (!import.meta.env.DEV) {
    return <Alert tone="error">Sign-in isn&apos;t available right now. Please try again later.</Alert>
  }
  return (
    <Alert tone="error">
      <p>
        Sign-in isn&apos;t set up yet: <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> must
        be set in <code>frontend/.env</code>. Restart the dev server after editing it.
      </p>
      <p>
        <Link to="/setup" className="font-medium underline">
          Open the setup check
        </Link>
      </p>
    </Alert>
  )
}
