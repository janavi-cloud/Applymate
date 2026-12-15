import { createClient } from '@supabase/supabase-js'

// Both values are safe to ship to the browser. The service-role/secret key
// must never appear in the frontend.
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '')
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()

export const hasSupabaseKey = Boolean(SUPABASE_ANON_KEY)
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)

// Session handling (Phase 4). The session is kept in this browser's
// localStorage and refreshed automatically. PKCE means supabase-js never reads
// access tokens from a URL; email links carry one-time token hashes instead
// (docs/PHASE_4_PLAN.md §19).
export const AUTH_OPTIONS = Object.freeze({
  flowType: 'pkce',
  persistSession: true,
  autoRefreshToken: true,
  detectSessionInUrl: true,
})

// null until frontend/.env is filled in, so pages can show a setup message
// instead of crashing.
export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { ...AUTH_OPTIONS } })
  : null

/** Calls the Supabase Auth health endpoint with the browser's key. */
export async function checkSupabaseConnection() {
  if (!isSupabaseConfigured) {
    return { ok: false, detail: 'Skipped: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set' }
  }
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: SUPABASE_ANON_KEY },
    })
    if (response.ok) return { ok: true, detail: 'Connected to Supabase' }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, detail: `Supabase rejected VITE_SUPABASE_ANON_KEY (HTTP ${response.status})` }
    }
    return { ok: false, detail: `Unexpected response from Supabase (HTTP ${response.status})` }
  } catch {
    return { ok: false, detail: `Could not reach ${SUPABASE_URL}. Check VITE_SUPABASE_URL.` }
  }
}
