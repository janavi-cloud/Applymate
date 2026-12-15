// A scriptable stand-in for supabase.auth, so tests never contact Supabase.
// Each method is a vi.fn with realistic default behaviour; tests override one
// call with e.g. supabase.auth.signInWithPassword.mockResolvedValueOnce(...).

import { AuthApiError, AuthRetryableFetchError, AuthWeakPasswordError } from '@supabase/supabase-js'
import { vi } from 'vitest'

export const TEST_USER = Object.freeze({ id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' })

export function fakeSession(overrides = {}) {
  return {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    expires_in: 3600,
    token_type: 'bearer',
    user: { ...TEST_USER },
    ...overrides,
  }
}

export function apiError(code, status = 400) {
  return new AuthApiError(`Supabase message for ${code}`, status, code)
}

export function networkError() {
  return new AuthRetryableFetchError('Failed to fetch', 0)
}

export function weakPasswordError(reasons) {
  return new AuthWeakPasswordError('Password is too weak', 422, reasons)
}

export function failWith(error) {
  return { data: { user: null, session: null }, error }
}

function createAuth() {
  const listeners = new Set()
  const state = { session: null, holdInitialSession: false }

  function notify(event, session) {
    state.session = session
    for (const listener of [...listeners]) listener(event, session)
  }

  const auth = {
    /** Session supabase-js would have read from storage at start-up. */
    setInitialSession(session, { hold = false } = {}) {
      state.session = session
      state.holdInitialSession = hold
    },
    get currentSession() {
      return state.session
    },
    /** Fires an auth event, as supabase-js does (e.g. a sign-out in another tab). */
    emit(event, session = state.session) {
      notify(event, session)
    },
    listenerCount: () => listeners.size,

    onAuthStateChange: vi.fn((callback) => {
      listeners.add(callback)
      if (!state.holdInitialSession) callback('INITIAL_SESSION', state.session)
      return { data: { subscription: { unsubscribe: vi.fn(() => listeners.delete(callback)) } } }
    }),
    getSession: vi.fn(async () => ({ data: { session: state.session }, error: null })),
    refreshSession: vi.fn(async () => {
      if (!state.session) return failWith(apiError('refresh_token_not_found'))
      const session = { ...state.session, access_token: 'test-refreshed-token' }
      notify('TOKEN_REFRESHED', session)
      return { data: { session, user: session.user }, error: null }
    }),
    signUp: vi.fn(async ({ email }) => ({
      data: { user: { id: 'new-user', email, identities: [{ id: 'identity' }] }, session: null },
      error: null,
    })),
    signInWithPassword: vi.fn(async () => {
      const session = fakeSession()
      notify('SIGNED_IN', session)
      return { data: { session, user: session.user }, error: null }
    }),
    signOut: vi.fn(async () => {
      notify('SIGNED_OUT', null)
      return { error: null }
    }),
    resend: vi.fn(async () => ({ data: { user: null, session: null }, error: null })),
    resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: null })),
    verifyOtp: vi.fn(async ({ type }) => {
      const session = fakeSession()
      notify(type === 'recovery' ? 'PASSWORD_RECOVERY' : 'SIGNED_IN', session)
      return { data: { session, user: session.user }, error: null }
    }),
    updateUser: vi.fn(async () => {
      notify('USER_UPDATED', state.session)
      return { data: { user: state.session?.user ?? null }, error: null }
    }),
  }
  return auth
}

/** Replaces services/supabaseClient.js in every test (see setup.js). */
export function createFakeSupabaseModule() {
  const supabase = { auth: createAuth() }
  return {
    SUPABASE_URL: 'https://test-project.supabase.co',
    hasSupabaseKey: true,
    isSupabaseConfigured: true,
    AUTH_OPTIONS: Object.freeze({ flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }),
    supabase,
    /** Fresh fake auth for the next test. */
    resetFakeAuth() {
      supabase.auth = createAuth()
    },
    checkSupabaseConnection: vi.fn(async () => ({ ok: true, detail: 'Connected to Supabase' })),
  }
}
