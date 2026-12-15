// Turns Supabase Auth errors into short, safe messages. Messages are chosen by
// error code, never copied from Supabase's own text.

import { PASSWORD_MIN_LENGTH } from '../utils/validation'

export const AUTH_MESSAGES = {
  invalid_credentials: 'Email or password is incorrect.',
  email_not_confirmed: 'Please confirm your email address first. Use the link we sent you.',
  weak_password: 'Choose a stronger password.',
  same_password: 'Choose a password different from your current one.',
  link_invalid: 'This link has expired or has already been used.',
  rate_limited: 'Too many attempts. Please wait a few minutes and try again.',
  signup_disabled: 'New sign-ups are currently closed.',
  email_not_deliverable: "We can't send email to this address. Check it, or use a different address.",
  session_missing: 'Your session has ended. Please sign in again.',
  validation_failed: 'Check the details you entered and try again.',
  network: "Can't reach the sign-in service. Check your connection and try again.",
  not_configured: "Sign-in isn't set up for this app yet.",
  unknown: 'Something went wrong. Please try again.',
}

// Supabase error code -> our code.
const CODE_MAP = {
  invalid_credentials: 'invalid_credentials',
  email_not_confirmed: 'email_not_confirmed',
  weak_password: 'weak_password',
  same_password: 'same_password',
  otp_expired: 'link_invalid',
  flow_state_expired: 'link_invalid',
  flow_state_not_found: 'link_invalid',
  bad_code_verifier: 'link_invalid',
  over_request_rate_limit: 'rate_limited',
  over_email_send_rate_limit: 'rate_limited',
  over_sms_send_rate_limit: 'rate_limited',
  signup_disabled: 'signup_disabled',
  email_provider_disabled: 'signup_disabled',
  email_address_not_authorized: 'email_not_deliverable',
  email_address_invalid: 'email_not_deliverable',
  session_not_found: 'session_missing',
  session_expired: 'session_missing',
  refresh_token_not_found: 'session_missing',
  refresh_token_already_used: 'session_missing',
  validation_failed: 'validation_failed',
}

const WEAK_PASSWORD_REASONS = {
  length: `use at least ${PASSWORD_MIN_LENGTH} characters`,
  characters: 'include at least one letter and one number',
  pwned: 'this password has appeared in a data breach, so pick another',
}

/** Our short code for a Supabase Auth error (see AUTH_MESSAGES). */
export function authErrorCode(error) {
  if (!error) return null
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return 'network'
  if (error.name === 'AuthSessionMissingError') return 'session_missing'
  if (error.code && CODE_MAP[error.code]) return CODE_MAP[error.code]
  if (error.status === 429) return 'rate_limited'
  return 'unknown'
}

/** A message that is safe to show to the user. */
export function describeAuthError(error) {
  const code = authErrorCode(error)
  if (!code) return null
  if (code === 'weak_password' && Array.isArray(error.reasons) && error.reasons.length) {
    const reasons = error.reasons.map((reason) => WEAK_PASSWORD_REASONS[reason]).filter(Boolean)
    if (reasons.length) return `Choose a stronger password: ${reasons.join('; ')}.`
  }
  return AUTH_MESSAGES[code]
}
