import { Loader2, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import Alert from '../components/Alert'
import { useApiResource } from '../hooks/useApiResource'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' })

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date)
}

/**
 * The signed-in user's own data, loaded from FastAPI with their token.
 * Phase 9 turns this into the full dashboard.
 */
export default function DashboardPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [notice] = useState(() => (typeof location.state?.notice === 'string' ? location.state.notice : null))
  const profile = useApiResource('/api/profile/me')
  const stats = useApiResource('/api/dashboard/stats')

  // Show a one-time notice (e.g. "password updated") without repeating it after a reload.
  useEffect(() => {
    if (location.state?.notice) navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  const name = profile.data?.full_name?.trim()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{name ? `Welcome, ${name}` : 'Welcome'}</h1>
        <p className="mt-1 text-sm text-slate-600">Your ApplyMate AI account at a glance.</p>
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Your profile" resource={profile} failure="We couldn't load your profile.">
          {(data) => (
            <dl className="space-y-3 text-sm">
              <Row label="Name" value={name || 'Not added yet'} />
              <Row label="Email" value={data.email || 'Not added yet'} />
              <Row label="Member since" value={formatDate(data.created_at)} />
            </dl>
          )}
        </Card>

        <Card title="Profile completion" resource={stats} failure="We couldn't load your profile completion.">
          {(data) => <Completion completion={data.profile_completion} />}
        </Card>
      </div>
    </div>
  )
}

function Card({ title, resource, failure, children }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="mt-3">
        {resource.status === 'loading' && (
          <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
            <Loader2 aria-hidden="true" className="size-4 animate-spin text-indigo-600" />
            Loading…
          </p>
        )}
        {resource.status === 'error' && (
          <div className="space-y-3">
            <Alert tone="error">
              {failure} {resource.error}
            </Alert>
            <button
              type="button"
              onClick={resource.reload}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Try again
            </button>
          </div>
        )}
        {resource.status === 'ready' && children(resource.data)}
      </div>
    </section>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4">
      <dt className="text-slate-500">{label}</dt>
      <dd className="break-all font-medium text-slate-900">{value}</dd>
    </div>
  )
}

function Completion({ completion }) {
  if (!completion) return <p className="text-sm text-slate-600">No completion data yet.</p>
  const { percent, completed, total, missing } = completion
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-baseline justify-between">
        <span className="text-3xl font-semibold text-slate-900">{percent}%</span>
        <span className="text-slate-600">
          {completed} of {total} complete
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Profile completion"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-slate-100"
      >
        <div className="h-full rounded-full bg-indigo-600" style={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }} />
      </div>
      {missing?.length ? (
        <div>
          <p className="font-medium text-slate-800">Still to add</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-600">
            {missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-emerald-700">Your profile is complete.</p>
      )}
    </div>
  )
}
