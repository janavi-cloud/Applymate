import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiError, failWith, networkError } from '../test/fakeSupabase'
import * as authService from './authService'
import { supabase } from './supabaseClient'

const PASSWORD = 'Sup3r-secret-pass'
const REDIRECT = `${window.location.origin}/auth/confirm`
const HASH = 'a'.repeat(56)

function expectPasswordNotKept() {
  const stored = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })
  expect(stored.includes(PASSWORD)).toBe(false)
}

afterEach(() => {
  expectPasswordNotKept()
})

describe('register', () => {
  it('sends the name as metadata and the confirm page as the email link target', async () => {
    const result = await authService.register({ fullName: '  Ada Lovelace ', email: ' ada@example.com ', password: PASSWORD })
    expect(supabase.auth.signUp).toHaveBeenCalledWith({
      email: 'ada@example.com',
      password: PASSWORD,
      options: { data: { full_name: 'Ada Lovelace' }, emailRedirectTo: REDIRECT },
    })
    expect(result).toMatchObject({ ok: true, signedIn: false })
  })

  it('reports signedIn when Supabase returns a session (email confirmation off)', async () => {
    supabase.auth.signUp.mockResolvedValueOnce({ data: { user: {}, session: { access_token: 'x' } }, error: null })
    expect(await authService.register({ fullName: 'A', email: 'a@b.co', password: PASSWORD })).toMatchObject({
      ok: true,
      signedIn: true,
    })
  })

  it.each(['user_already_exists', 'email_exists'])('looks like success when Supabase says %s', async (code) => {
    supabase.auth.signUp.mockResolvedValueOnce(failWith(apiError(code, 422)))
    expect(await authService.register({ fullName: 'A', email: 'a@b.co', password: PASSWORD })).toMatchObject({
      ok: true,
      signedIn: false,
    })
  })

  it('reports other errors with a safe message', async () => {
    supabase.auth.signUp.mockResolvedValueOnce(failWith(apiError('over_email_send_rate_limit', 429)))
    expect(await authService.register({ fullName: 'A', email: 'a@b.co', password: PASSWORD })).toEqual({
      ok: false,
      code: 'rate_limited',
      supabaseCode: 'over_email_send_rate_limit',
      message: 'Too many attempts. Please wait a few minutes and try again.',
    })
  })

  it('never throws, even if supabase-js does', async () => {
    supabase.auth.signUp.mockRejectedValueOnce(networkError())
    expect(await authService.register({ fullName: 'A', email: 'a@b.co', password: PASSWORD })).toMatchObject({
      ok: false,
      code: 'network',
    })
  })
})

describe('signIn / signOut', () => {
  it('signs in with the trimmed email and the exact password', async () => {
    const result = await authService.signIn({ email: ' ada@example.com', password: ` ${PASSWORD} ` })
    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'ada@example.com', password: ` ${PASSWORD} ` })
    expect(result.ok).toBe(true)
  })

  it('does not hand tokens back to pages', async () => {
    const result = await authService.signIn({ email: 'ada@example.com', password: PASSWORD })
    expect(JSON.stringify(result)).not.toMatch(/token/)
  })

  it('reports wrong credentials', async () => {
    supabase.auth.signInWithPassword.mockResolvedValueOnce(failWith(apiError('invalid_credentials')))
    expect(await authService.signIn({ email: 'ada@example.com', password: PASSWORD })).toMatchObject({
      ok: false,
      code: 'invalid_credentials',
      message: 'Email or password is incorrect.',
    })
  })

  it('signs out of this browser only', async () => {
    await authService.signOut()
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
})

describe('email links', () => {
  it('resends the confirmation email to the confirm page', async () => {
    await authService.resendConfirmation(' ada@example.com ')
    expect(supabase.auth.resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'ada@example.com',
      options: { emailRedirectTo: REDIRECT },
    })
  })

  it('requests a reset link to the confirm page', async () => {
    await authService.requestPasswordReset(' ada@example.com ')
    expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith('ada@example.com', { redirectTo: REDIRECT })
  })

  it.each(['email', 'signup', 'recovery'])('verifies a %s link with the token hash in the request body', async (type) => {
    const result = await authService.verifyEmailLink({ tokenHash: HASH, type })
    expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: HASH, type })
    expect(result.ok).toBe(true)
  })

  it.each([
    [HASH, 'magiclink'],
    [HASH, 'invite'],
    [HASH, ''],
    [HASH, null],
    ['', 'email'],
    [null, 'email'],
    ['abc def', 'email'],
    ['abc"><script>', 'email'],
    ['a'.repeat(257), 'email'],
  ])('refuses link %j / %j without calling Supabase', async (tokenHash, type) => {
    const result = await authService.verifyEmailLink({ tokenHash, type })
    expect(result).toMatchObject({ ok: false, code: 'link_invalid' })
    expect(supabase.auth.verifyOtp).not.toHaveBeenCalled()
  })

  it('accepts PKCE-style hashes with an underscore', () => {
    expect(authService.isValidEmailLink(`pkce_${HASH}`, 'email')).toBe(true)
  })

  it('reports an expired or used link', async () => {
    supabase.auth.verifyOtp.mockResolvedValueOnce(failWith(apiError('otp_expired', 403)))
    expect(await authService.verifyEmailLink({ tokenHash: HASH, type: 'email' })).toMatchObject({
      ok: false,
      code: 'link_invalid',
      message: 'This link has expired or has already been used.',
    })
  })
})

describe('updatePassword', () => {
  it('updates the password', async () => {
    await authService.updatePassword(PASSWORD)
    expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: PASSWORD })
  })

  it('reports a reused password', async () => {
    supabase.auth.updateUser.mockResolvedValueOnce(failWith(apiError('same_password', 422)))
    expect(await authService.updatePassword(PASSWORD)).toMatchObject({ ok: false, code: 'same_password' })
  })
})

describe('isSafeToShowOnNeutralForm', () => {
  const failure = (code, supabaseCode = null) => ({ ok: false, code, supabaseCode })

  it('shows only failures that say nothing about the address', () => {
    expect(authService.isSafeToShowOnNeutralForm(failure('network'))).toBe(true)
    expect(authService.isSafeToShowOnNeutralForm(failure('not_configured'))).toBe(true)
    expect(authService.isSafeToShowOnNeutralForm(failure('rate_limited', 'over_request_rate_limit'))).toBe(true)
  })

  it('hides failures that only happen for existing accounts', () => {
    expect(authService.isSafeToShowOnNeutralForm(failure('rate_limited', 'over_email_send_rate_limit'))).toBe(false)
    expect(authService.isSafeToShowOnNeutralForm(failure('email_not_deliverable', 'email_address_not_authorized'))).toBe(
      false,
    )
    expect(authService.isSafeToShowOnNeutralForm(failure('unknown', 'unexpected_failure'))).toBe(false)
    expect(authService.isSafeToShowOnNeutralForm({ ok: true })).toBe(false)
  })
})

describe('no logging', () => {
  it('never writes the password to the console', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((name) => vi.spyOn(console, name))
    supabase.auth.signInWithPassword.mockRejectedValueOnce(new Error('boom'))
    await authService.signIn({ email: 'ada@example.com', password: PASSWORD })
    await authService.register({ fullName: 'A', email: 'a@b.co', password: PASSWORD })
    await authService.updatePassword(PASSWORD)
    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls).includes(PASSWORD)).toBe(false)
    }
  })
})
