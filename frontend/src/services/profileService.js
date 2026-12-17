// The only module that calls the profile endpoints. Every call goes through the
// API client, which adds the signed-in user's access token; the backend decides
// whose data it is from that token. Request bodies never name a user: each
// endpoint accepts only the fields its form edits (an allow-list), and the API
// refuses unknown fields as well.

import { FORM_FIELDS } from '../utils/profileFormat'
import { api } from './api'

const RECORD_KINDS = new Set(['education', 'experience', 'skills'])
const PROFILE_FIELDS = [...FORM_FIELDS.personal, ...FORM_FIELDS.salary, ...FORM_FIELDS.links]

/** The list endpoint of a record kind, or one record's endpoint. */
export function recordPath(kind, id) {
  if (!RECORD_KINDS.has(kind)) throw new Error(`Unknown record kind: ${kind}`)
  if (id === undefined) return `/api/${kind}`
  if (typeof id !== 'string' || !id) throw new Error('A record id is required')
  return `/api/${kind}/${encodeURIComponent(id)}`
}

/** Refuses a body with any field outside `allowed` (so nothing else can ever be sent). */
function checkedBody(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('A request body object is required')
  const unexpected = Object.keys(body).filter((name) => !allowed.includes(name))
  if (unexpected.length) throw new Error(`Refusing to send unexpected fields: ${unexpected.join(', ')}`)
  return body
}

export async function getProfile() {
  return (await api.get('/api/profile/me')).data
}

/** Partial update: send only the changed fields; null clears a field. */
export async function updateProfile(changes) {
  return (await api.put('/api/profile/me', checkedBody(changes, PROFILE_FIELDS))).data
}

export async function getPreferences() {
  return (await api.get('/api/profile/preferences')).data
}

/** Partial upsert: send only the changed fields; an empty list clears a list. */
export async function updatePreferences(changes) {
  return (await api.put('/api/profile/preferences', checkedBody(changes, FORM_FIELDS.preferences))).data
}

export async function listRecords(kind) {
  return (await api.get(recordPath(kind))).data
}

export async function createRecord(kind, body) {
  return (await api.post(recordPath(kind), checkedBody(body, FORM_FIELDS[kind]))).data
}

export async function updateRecord(kind, id, body) {
  return (await api.put(recordPath(kind, id), checkedBody(body, FORM_FIELDS[kind]))).data
}

export async function deleteRecord(kind, id) {
  await api.delete(recordPath(kind, id))
}

/** { percent, completed, total, missing } from the dashboard statistics. */
export async function getCompletion() {
  return (await api.get('/api/dashboard/stats')).data?.profile_completion ?? null
}
