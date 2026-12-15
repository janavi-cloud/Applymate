// Every Supabase Auth call the web app makes. Each function resolves to
// { ok, code, supabaseCode, message } and never throws, so pages only decide
// what to show. Passwords go straight to Supabase over HTTPS; they are never
// stored, logged or put in a URL. Email links: docs/PHASE_4_PLAN.md §19.

import { AUTH_MESSAGES, authErrorCode, describeAuthError } from './authErrors'
import { supabase } from './supabaseClient'

export const CONFIRM_PATH = '/auth/confirm'
export const EMAIL_LINK_TYPES = Object.freeze(['email', 'signup', 'recovery'])
const TOKEN_HASH_SHAPE = /^[A-Za-z0-9_-]{1,256}$/

// Supabase answers these only when an address is already registered; the
// register page must look the same either way.
const ALREADY_REGISTERED = new Set(['user_already_exists', 'email_exists'])

const NOT_CONFIGURED = Object.freeze({
  ok: false,
  code: 'not_configured',
  supabaseCode: null,
  message: AUTH_MESSAGES.not_configured,
})

function success(extra = {}) {
  return { ok: true, code: null, supabaseCode: null, message: null, ...extra }
}

function failure(error) {
  return {
    ok: false,
    code: authErrorCode(error),
    supabaseCode: typeof error?.code === 'string' ? error.code : null,
    message: describeAuthError(error),
  }
}

async function run(action, pick = () => ({})) {
  if (!supabase) return NOT_CONFIGURED
  try {
    const { data, error } = await action(supabase.auth)
    return error ? failure(error) : success(pick(data))
  } catch (error) {
    return failure(error)
  }
}

/**
 * Forgot-password and resend always answer with the same neutral message, so
 * nobody can learn whether an address has an account. Only failures that say
 * nothing about the address are shown instead: no connection, not set up, or
 * Supabase's per-IP request limit. (Email-sending errors and the per-address
 * email limit can only happen for existing accounts, so they stay hidden.)
 */
export function isSafeToShowOnNeutralForm(result) {
  return (
    !result.ok &&
    (result.code === 'network' ||
      result.code === 'not_configured' ||
      result.supabaseCode === 'over_request_rate_limit')
  )
}

/**
 * Where confirmation and reset emails send the user. Supabase keeps this URL only if it accepts it:
 * same scheme and host as the Site URL, a loopback address such as 127.0.0.1, or an entry in the
 * Redirect URLs list. Otherwise the email links to the Site URL instead.
 */
export function emailLinkRedirectUrl() {
  return `${window.location.origin}${CONFIRM_PATH}`
}

/** True when an email link's parameters are worth sending to Supabase. */
export function isValidEmailLink(tokenHash, type) {
  return typeof tokenHash === 'string' && TOKEN_HASH_SHAPE.test(tokenHash) && EMAIL_LINK_TYPES.includes(type)
}

export async function register({ fullName, email, password }) {
  const result = await run(
    (auth) =>
      auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: fullName.trim() }, emailRedirectTo: emailLinkRedirectUrl() },
      }),
    // A session only comes back if the project does not require email confirmation.
    (data) => ({ signedIn: Boolean(data?.session) }),
  )
  if (!result.ok && ALREADY_REGISTERED.has(result.supabaseCode)) return success({ signedIn: false })
  return result
}

export function signIn({ email, password }) {
  return run((auth) => auth.signInWithPassword({ email: email.trim(), password }))
}

/** Signs out of this browser only: the local session is removed first, then its refresh token is revoked. */
export function signOut() {
  return run((auth) => auth.signOut({ scope: 'local' }))
}

export function resendConfirmation(email) {
  return run((auth) =>
    auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: emailLinkRedirectUrl() } }),
  )
}

export function requestPasswordReset(email) {
  return run((auth) => auth.resetPasswordForEmail(email.trim(), { redirectTo: emailLinkRedirectUrl() }))
}

/** Exchanges an email link's one-time token hash for a session (POST /auth/v1/verify). */
export async function verifyEmailLink({ tokenHash, type }) {
  if (!isValidEmailLink(tokenHash, type)) {
    return { ok: false, code: 'link_invalid', supabaseCode: null, message: AUTH_MESSAGES.link_invalid }
  }
  return run((auth) => auth.verifyOtp({ token_hash: tokenHash, type }))
}

export function updatePassword(password) {
  return run((auth) => auth.updateUser({ password }))
}
