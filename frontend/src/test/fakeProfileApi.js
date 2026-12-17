// A stateful, in-memory stand-in for the profile endpoints of the FastAPI
// backend, for page and journey tests. Data is kept per user, chosen by the
// access token, so one user can never see or change another user's records.
// It mirrors the API behaviour the pages rely on: partial updates, 201/204,
// 404 for unknown ids, 409 for duplicate skills, 422 for unknown fields, list
// order and the profile completion checklist. Nothing leaves the test.

import { installFakeBackend } from './fakeBackend'
import { TEST_USER } from './fakeSupabase'

export const USER_B = Object.freeze({ id: '22222222-2222-4222-8222-222222222222', email: 'grace@example.com' })

const TOKEN_USERS = {
  'Bearer test-access-token': TEST_USER,
  'Bearer test-refreshed-token': TEST_USER,
  'Bearer token-b': USER_B,
}

// Exact labels of backend/app/services/dashboard_service.py, in its order.
export const PROFILE_CHECKLIST = [
  ['full_name', 'Full name'],
  ['email', 'E-mail'],
  ['phone', 'Phone number'],
  ['location', 'Location'],
  ['professional_summary', 'Professional summary'],
  ['total_experience', 'Total experience'],
  ['current_ctc', 'Current CTC'],
  ['expected_ctc', 'Expected CTC'],
  ['notice_period', 'Notice period'],
  ['linkedin_url', 'LinkedIn profile'],
]
export const COMPLETION_LABELS = [
  ...PROFILE_CHECKLIST.map(([, label]) => label),
  'At least one education entry',
  'At least one work experience entry (or total experience 0 for freshers)',
  'At least one skill',
  'Preferred roles',
  'An uploaded resume',
]

const PROFILE_FIELDS = [
  'full_name',
  'email',
  'phone',
  'date_of_birth',
  'location',
  'linkedin_url',
  'github_url',
  'portfolio_url',
  'current_ctc',
  'expected_ctc',
  'salary_currency',
  'total_experience',
  'notice_period',
  'professional_summary',
]
const PREFERENCE_FIELDS = [
  'preferred_roles',
  'preferred_locations',
  'preferred_work_mode',
  'preferred_salary',
  'preferred_employment_type',
]
const RECORD_FIELDS = {
  education: ['degree', 'institution', 'specialization', 'graduation_year', 'cgpa'],
  experience: ['company_name', 'designation', 'employment_type', 'start_date', 'end_date', 'is_current', 'description'],
  skills: ['skill_name', 'proficiency_level', 'category'],
}
const REQUIRED = { education: ['degree', 'institution'], experience: ['company_name', 'designation', 'start_date'], skills: ['skill_name'] }

let clock = 0
function timestamp() {
  clock += 1
  return new Date(Date.UTC(2026, 11, 15, 10, 0, clock)).toISOString()
}

let sequence = 0
/** A UUID-shaped id that is unique within the test run. */
export function nextId() {
  sequence += 1
  return `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`
}

export function emptyProfile(user, overrides = {}) {
  const now = timestamp()
  return {
    id: user.id,
    full_name: null,
    email: user.email,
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
    created_at: now,
    updated_at: now,
    ...overrides,
  }
}

function filled(value) {
  if (value === null || value === undefined) return false
  return typeof value === 'string' ? Boolean(value.trim()) : true
}

function reply(status, data) {
  return { status, data: data === undefined ? undefined : structuredClone(data) }
}

function invalid(items) {
  return reply(422, { detail: items, code: 'validation_error', request_id: 'req-validation' })
}

function unexpectedFields(body, allowed) {
  const extra = Object.keys(body ?? {}).filter((name) => !allowed.includes(name))
  return extra.map((name) => ({ type: 'extra_forbidden', loc: ['body', name], msg: 'Extra inputs are not permitted' }))
}

function byOrder(kind) {
  const desc = (a, b) => (a < b ? 1 : a > b ? -1 : 0)
  if (kind === 'education') {
    return (a, b) => {
      if (a.graduation_year === null && b.graduation_year !== null) return 1
      if (b.graduation_year === null && a.graduation_year !== null) return -1
      return (b.graduation_year ?? 0) - (a.graduation_year ?? 0) || desc(a.created_at, b.created_at)
    }
  }
  if (kind === 'experience') return (a, b) => desc(a.start_date, b.start_date) || desc(a.created_at, b.created_at)
  return (a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0)
}

/** Holds every user's data. `seed(user, data)` sets a user's starting data. */
export function createProfileStore() {
  const users = new Map()

  function forUser(user) {
    if (!users.has(user.id)) {
      users.set(user.id, { profile: emptyProfile(user), preferences: null, education: [], experience: [], skills: [] })
    }
    return users.get(user.id)
  }

  return {
    forUser,
    seed(user, data = {}) {
      const state = forUser(user)
      if (data.profile) state.profile = { ...state.profile, ...data.profile }
      if (data.preferences) state.preferences = { ...data.preferences }
      for (const kind of ['education', 'experience', 'skills']) {
        for (const record of data[kind] ?? []) {
          const now = timestamp()
          const blank = Object.fromEntries(RECORD_FIELDS[kind].map((name) => [name, name === 'is_current' ? false : null]))
          state[kind].push({ ...blank, id: nextId(), created_at: now, updated_at: now, ...record })
        }
      }
      return state
    },
    /** Removes a record behind the page's back (as another tab would). */
    removeRecord(user, kind, id) {
      const state = forUser(user)
      state[kind] = state[kind].filter((record) => record.id !== id)
    },
  }
}

function completionFor(state) {
  const { profile, preferences } = state
  const missing = PROFILE_CHECKLIST.filter(([name]) => !filled(profile[name])).map(([, label]) => label)
  if (state.education.length === 0) missing.push('At least one education entry')
  const fresher = profile.total_experience !== null && Number(profile.total_experience) === 0
  if (state.experience.length === 0 && !fresher) {
    missing.push('At least one work experience entry (or total experience 0 for freshers)')
  }
  if (state.skills.length === 0) missing.push('At least one skill')
  if (!preferences?.preferred_roles?.length) missing.push('Preferred roles')
  missing.push('An uploaded resume') // resumes come with Phase 6
  const total = COMPLETION_LABELS.length
  const completed = total - missing.length
  return { percent: Math.round((completed * 100) / total), completed, total, missing }
}

function statsFor(state) {
  return {
    applications: { total: 0, by_status: {}, by_platform: {}, monthly: [], interview_conversion: 0 },
    recent_applications: [],
    upcoming_follow_ups: [],
    profile_completion: completionFor(state),
  }
}

function handleRecords(state, kind, id, method, body) {
  const list = state[kind]
  if (id === undefined) {
    if (method === 'GET') return reply(200, [...list].sort(byOrder(kind)))
    if (method !== 'POST') return null
    const problems = unexpectedFields(body, RECORD_FIELDS[kind])
    for (const name of REQUIRED[kind]) {
      if (body?.[name] === undefined || body[name] === null || body[name] === '') {
        problems.push({ type: 'missing', loc: ['body', name], msg: 'Field required' })
      }
    }
    if (problems.length) return invalid(problems)
    if (kind === 'skills') {
      const duplicate = list.find((skill) => skill.skill_name.trim().toLowerCase() === body.skill_name.trim().toLowerCase())
      if (duplicate) return reply(409, { detail: `You already have the skill '${duplicate.skill_name}'`, code: 'conflict' })
    }
    if (kind === 'experience' && body.is_current && body.end_date) {
      return invalid([{ type: 'value_error', loc: ['body'], msg: 'Value error, A current job cannot have an end_date' }])
    }
    const now = timestamp()
    const blank = Object.fromEntries(RECORD_FIELDS[kind].map((name) => [name, name === 'is_current' ? false : null]))
    const record = { ...blank, ...body, id: nextId(), created_at: now, updated_at: now }
    list.push(record)
    return reply(201, record)
  }

  const record = list.find((item) => item.id === id)
  if (!record) return reply(404, { detail: 'Record not found', code: 'not_found', request_id: 'req-404' })
  if (method === 'DELETE') {
    state[kind] = list.filter((item) => item.id !== id)
    return { status: 204, data: undefined }
  }
  if (method !== 'PUT') return null
  const problems = unexpectedFields(body, RECORD_FIELDS[kind])
  if (problems.length) return invalid(problems)
  if (kind === 'skills' && body.skill_name !== undefined) {
    const duplicate = list.find(
      (skill) => skill.id !== id && skill.skill_name.trim().toLowerCase() === body.skill_name.trim().toLowerCase(),
    )
    if (duplicate) return reply(409, { detail: `You already have the skill '${duplicate.skill_name}'`, code: 'conflict' })
  }
  const changes = { ...body }
  if (kind === 'experience' && changes.is_current === true && !('end_date' in changes)) changes.end_date = null
  Object.assign(record, changes, { updated_at: timestamp() })
  return reply(200, record)
}

/**
 * Installs the fake API. `overrides` maps "METHOD /path" to a handler, for
 * failures and slow replies; everything else is answered from `store`.
 * Returns { requests, store }.
 */
export function installProfileApi({ store = createProfileStore(), overrides = {} } = {}) {
  function handle(config) {
    const user = TOKEN_USERS[config.headers?.Authorization]
    if (!user) return reply(401, { detail: 'Not authenticated', code: 'unauthorized' })
    const state = store.forUser(user)
    const method = config.method.toUpperCase()
    const body = config.data ? JSON.parse(config.data) : null
    const path = config.url

    if (path === '/api/profile/me') {
      if (method === 'GET') return reply(200, state.profile)
      if (method !== 'PUT') return null
      const problems = unexpectedFields(body, PROFILE_FIELDS)
      if (body && 'salary_currency' in body && body.salary_currency === null) {
        problems.push({ type: 'value_error', loc: ['body'], msg: 'Value error, salary_currency cannot be empty' })
      }
      if (problems.length) return invalid(problems)
      Object.assign(state.profile, body, { updated_at: timestamp() })
      return reply(200, state.profile)
    }
    if (path === '/api/profile/preferences') {
      const current = state.preferences ?? {
        preferred_roles: [],
        preferred_locations: [],
        preferred_work_mode: [],
        preferred_salary: null,
        preferred_employment_type: [],
        updated_at: null,
      }
      if (method === 'GET') return reply(200, current)
      if (method !== 'PUT') return null
      const problems = unexpectedFields(body, PREFERENCE_FIELDS)
      if (problems.length) return invalid(problems)
      state.preferences = { ...current, ...body, updated_at: timestamp() }
      return reply(200, state.preferences)
    }
    if (path === '/api/dashboard/stats' && method === 'GET') return reply(200, statsFor(state))

    const match = /^\/api\/(education|experience|skills)(?:\/([^/]+))?$/.exec(path)
    if (match) return handleRecords(state, match[1], match[2] && decodeURIComponent(match[2]), method, body)
    return null
  }

  const routes = {
    'GET /api/profile/me': handle,
    'GET /api/dashboard/stats': handle,
    ...overrides,
  }
  const requests = installFakeBackend(routes, { fallback: handle })
  return { requests, store }
}

/** The JSON body a request sent, or null. */
export function bodyOf(request) {
  return request.data ? JSON.parse(request.data) : null
}

/** Requests whose "METHOD /path" key matches (a string or a RegExp). */
export function requestsTo(requests, key) {
  return requests.filter((request) => (key instanceof RegExp ? key.test(request.key) : request.key === key))
}

/** Matches a field label with or without the required-field mark (" *"). */
export function labelText(name) {
  return new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\*)?$`)
}
