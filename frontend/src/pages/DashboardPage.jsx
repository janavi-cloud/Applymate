import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import Alert from '../components/Alert'
import ProfileCompletion from '../components/ProfileCompletion'
import ResourceStatus from '../components/ResourceStatus'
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
            <div className="space-y-4">
              <dl className="space-y-3 text-sm">
                <Row label="Name" value={name || 'Not added yet'} />
                <Row label="Email" value={data.email || 'Not added yet'} />
                <Row label="Member since" value={formatDate(data.created_at)} />
              </dl>
              <Link
                to="/profile"
                className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                Edit profile
              </Link>
            </div>
          )}
        </Card>

        <Card title="Profile completion" resource={stats} failure="We couldn't load your profile completion.">
          {(data) => <ProfileCompletion completion={data.profile_completion} />}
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
        <ResourceStatus resource={resource} failure={failure} />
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
