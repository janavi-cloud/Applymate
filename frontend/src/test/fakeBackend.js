// In-memory FastAPI for component tests: answers through the Axios adapter,
// so no request leaves the test.
import { AxiosError } from 'axios'
import { api } from '../services/api'
import { TEST_USER } from './fakeSupabase'

const originalAdapter = api.defaults.adapter

export const PROFILE = Object.freeze({
  id: TEST_USER.id,
  full_name: 'Ada Lovelace',
  email: TEST_USER.email,
  phone: null,
  date_of_birth: null,
  location: null,
  linkedin_url: null,
  github_url: null,
  portfolio_url: null,
  current_ctc: null,
  expected_ctc: null,
  salary_currency: 'INR',
  total_experience: null,
  notice_period: null,
  professional_summary: null,
  created_at: '2026-12-15T10:00:00Z',
  updated_at: '2026-12-15T10:00:00Z',
})

export const STATS = Object.freeze({
  applications: { total: 0, by_status: {}, by_platform: {}, monthly: [], interview_conversion: 0 },
  recent_applications: [],
  upcoming_follow_ups: [],
  profile_completion: { percent: 15, completed: 2, total: 13, missing: ['Phone number', 'At least one skill'] },
})

const DEFAULT_ROUTES = {
  'GET /api/profile/me': () => ({ status: 200, data: PROFILE }),
  'GET /api/dashboard/stats': () => ({ status: 200, data: STATS }),
}

/**
 * Installs the fake backend. `routes` maps "METHOD /path" to (config) => reply
 * ({ status, data, headers }) or a promise of one. `fallback(config, key)`, if
 * given, answers requests no route matches (e.g. paths with record ids) and
 * returns a reply or null. Returns the list of requests made.
 */
export function installFakeBackend(routes = {}, { fallback = null } = {}) {
  const requests = []
  const table = { ...DEFAULT_ROUTES, ...routes }
  api.defaults.adapter = async (config) => {
    const key = `${config.method.toUpperCase()} ${config.url}`
    requests.push({ key, authorization: config.headers.Authorization ?? null, data: config.data ?? null })
    const handler = table[key]
    let reply = handler ? await handler(config) : null
    if (!handler && fallback) reply = await fallback(config, key)
    reply ??= { status: 404, data: { detail: 'Not found', code: 'not_found' } }
    const response = { data: reply.data ?? {}, status: reply.status, statusText: '', headers: reply.headers ?? {}, config }
    if (config.validateStatus(response.status)) return response
    throw new AxiosError(`Request failed with status code ${reply.status}`, 'ERR_BAD_REQUEST', config, {}, response)
  }
  return requests
}

export function uninstallFakeBackend() {
  api.defaults.adapter = originalAdapter
}

/** A promise you resolve later, for checking loading states. */
export function deferred() {
  let resolve
  const promise = new Promise((done) => {
    resolve = done
  })
  return { promise, resolve }
}
