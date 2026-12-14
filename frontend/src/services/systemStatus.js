import { API_BASE_URL, api, describeApiError } from './api'
import { SUPABASE_URL, checkSupabaseConnection, hasSupabaseKey } from './supabaseClient'

const READINESS_LABELS = {
  configuration: 'Backend configuration (backend/.env)',
  supabase: 'Supabase connection from the backend',
}

const API_URL_MISSING = 'VITE_API_BASE_URL is not set in frontend/.env'

function frontendConfigChecks() {
  return [
    { label: 'VITE_SUPABASE_URL', ok: Boolean(SUPABASE_URL), detail: SUPABASE_URL || 'Not set' },
    { label: 'VITE_SUPABASE_ANON_KEY', ok: hasSupabaseKey, detail: hasSupabaseKey ? 'Set' : 'Not set' },
    { label: 'VITE_API_BASE_URL', ok: Boolean(API_BASE_URL), detail: API_BASE_URL || 'Not set' },
  ]
}

async function backendHealthCheck() {
  const label = 'Backend is running (GET /health)'
  if (!API_BASE_URL) return { label, ok: false, detail: API_URL_MISSING }
  try {
    const { data } = await api.get('/health')
    return { label, ok: true, detail: `${data.service} v${data.version} (${data.environment})` }
  } catch (error) {
    return { label, ok: false, detail: describeApiError(error) }
  }
}

async function backendReadinessChecks() {
  if (!API_BASE_URL) return []
  try {
    // /ready answers 503 with details when something is not configured.
    const { data } = await api.get('/ready', {
      validateStatus: (status) => status === 200 || status === 503,
    })
    return Object.entries(data.checks).map(([name, check]) => ({
      label: READINESS_LABELS[name] || name,
      ok: check.ok,
      detail: check.detail,
    }))
  } catch (error) {
    return [{ label: 'Backend readiness (GET /ready)', ok: false, detail: describeApiError(error) }]
  }
}

/** Runs every setup check. Never rejects: failures become failed checks. */
export async function loadSystemStatus() {
  const [health, readiness, supabase] = await Promise.all([
    backendHealthCheck(),
    backendReadinessChecks(),
    checkSupabaseConnection(),
  ])
  return [
    {
      title: 'Frontend configuration',
      description: 'Read from frontend/.env when the dev server starts.',
      checks: frontendConfigChecks(),
    },
    {
      title: 'Backend API',
      description: API_BASE_URL || 'VITE_API_BASE_URL is not set',
      checks: [health, ...readiness],
    },
    {
      title: 'Supabase from the browser',
      description: 'Used for sign-in in the web app.',
      checks: [{ label: 'Supabase Auth reachable with the browser key', ...supabase }],
    },
  ]
}
