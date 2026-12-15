import axios from 'axios'
import { supabase } from './supabaseClient'

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '')

export const api = axios.create({
  baseURL: API_BASE_URL || undefined,
  timeout: 15000,
})

// Send the signed-in user's Supabase access token with every request.
// The backend verifies it; the browser never decides which user it is.
// getSession() refreshes a token that is about to expire before returning it.
api.interceptors.request.use(async (config) => {
  if (supabase) {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (token) config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// --- The backend refused the token (401) ----------------------------------
// Refresh the session once and retry the request once. If the backend still
// refuses it, sign out of this browser so the user can sign in again.

let sessionRejectedHandler = null
let pendingRejection = null

/**
 * Registers what to do when the backend keeps refusing the session
 * (AuthProvider signs out with reason "expired"). Returns an unregister function.
 */
export function onSessionRejected(handler) {
  sessionRejectedHandler = handler
  return () => {
    if (sessionRejectedHandler === handler) sessionRejectedHandler = null
  }
}

function rejectSession() {
  // Several requests can fail at once; sign out only once.
  if (!pendingRejection) {
    const handler = sessionRejectedHandler ?? (() => supabase.auth.signOut({ scope: 'local' }))
    pendingRejection = Promise.resolve()
      .then(handler)
      .catch(() => {})
      .finally(() => {
        pendingRejection = null
      })
  }
  return pendingRejection
}

api.interceptors.response.use(undefined, async (error) => {
  const { config, response } = error
  const sentToken = Boolean(config?.headers?.Authorization)
  if (!supabase || !config || response?.status !== 401 || !sentToken) throw error

  if (!config.applymateRetried) {
    config.applymateRetried = true
    let refreshed
    try {
      const { data, error: refreshError } = await supabase.auth.refreshSession()
      refreshed = !refreshError && Boolean(data?.session)
    } catch {
      refreshed = false
    }
    // Retry once; the request interceptor attaches the new token. If the retry
    // is refused too, this handler runs again for it and signs out.
    if (refreshed) return api.request(config)
  }
  await rejectSession()
  throw error
})

const REQUEST_ID_SHAPE = /^[A-Za-z0-9._-]{1,64}$/

/** Turns an Axios error into a sentence that can be shown to the user. */
export function describeApiError(error) {
  if (error.response) {
    const { data, status, headers } = error.response
    const detail = typeof data?.detail === 'string' ? data.detail : `Request failed (HTTP ${status})`
    const requestId = data?.request_id ?? headers?.['x-request-id']
    return typeof requestId === 'string' && REQUEST_ID_SHAPE.test(requestId)
      ? `${detail} (Reference: ${requestId})`
      : detail
  }
  if (error.code === 'ECONNABORTED') return 'The backend took too long to respond'
  return `Cannot reach the backend at ${API_BASE_URL}. Is it running?`
}
