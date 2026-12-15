import { describe, expect, it } from 'vitest'
import { apiError, networkError, weakPasswordError } from '../test/fakeSupabase'
import { AUTH_MESSAGES, authErrorCode, describeAuthError } from './authErrors'
import { AuthSessionMissingError } from '@supabase/supabase-js'

describe('authErrorCode / describeAuthError', () => {
  it.each([
    ['invalid_credentials', 400, 'invalid_credentials'],
    ['email_not_confirmed', 400, 'email_not_confirmed'],
    ['same_password', 422, 'same_password'],
    ['otp_expired', 403, 'link_invalid'],
    ['flow_state_expired', 400, 'link_invalid'],
    ['flow_state_not_found', 404, 'link_invalid'],
    ['bad_code_verifier', 400, 'link_invalid'],
    ['over_request_rate_limit', 429, 'rate_limited'],
    ['over_email_send_rate_limit', 429, 'rate_limited'],
    ['signup_disabled', 422, 'signup_disabled'],
    ['email_provider_disabled', 422, 'signup_disabled'],
    ['email_address_not_authorized', 400, 'email_not_deliverable'],
    ['email_address_invalid', 400, 'email_not_deliverable'],
    ['session_not_found', 403, 'session_missing'],
    ['refresh_token_not_found', 400, 'session_missing'],
    ['validation_failed', 400, 'validation_failed'],
  ])('Supabase %s (HTTP %i) -> %s', (supabaseCode, status, code) => {
    const error = apiError(supabaseCode, status)
    expect(authErrorCode(error)).toBe(code)
    expect(describeAuthError(error)).toBe(AUTH_MESSAGES[code])
  })

  it('treats any other 429 as a rate limit', () => {
    expect(authErrorCode(apiError('something_new', 429))).toBe('rate_limited')
  })

  it('reports network failures', () => {
    expect(authErrorCode(networkError())).toBe('network')
    expect(describeAuthError(networkError())).toBe(AUTH_MESSAGES.network)
  })

  it('reports a missing session', () => {
    expect(authErrorCode(new AuthSessionMissingError())).toBe('session_missing')
  })

  it('never shows Supabase’s own text for unknown errors', () => {
    const error = apiError('unexpected_failure', 500)
    expect(authErrorCode(error)).toBe('unknown')
    expect(describeAuthError(error)).toBe(AUTH_MESSAGES.unknown)
    expect(describeAuthError(new Error('internal detail: db timeout'))).toBe(AUTH_MESSAGES.unknown)
  })

  it('explains weak-password reasons', () => {
    expect(describeAuthError(weakPasswordError(['length', 'characters']))).toBe(
      'Choose a stronger password: use at least 8 characters; include at least one letter and one number.',
    )
    expect(describeAuthError(weakPasswordError(['pwned']))).toMatch(/data breach/)
    expect(describeAuthError(weakPasswordError([]))).toBe(AUTH_MESSAGES.weak_password)
  })

  it('returns null for no error', () => {
    expect(authErrorCode(null)).toBeNull()
    expect(describeAuthError(undefined)).toBeNull()
  })
})
