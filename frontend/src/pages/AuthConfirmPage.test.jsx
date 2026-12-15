import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { hasPasswordRecovery } from '../services/passwordRecovery'
import { supabase } from '../services/supabaseClient'
import { installFakeBackend } from '../test/fakeBackend'
import { apiError, failWith, fakeSession, networkError } from '../test/fakeSupabase'
import { currentUrl, renderApp } from '../test/renderApp'

const HASH = 'c'.repeat(56)
const link = (type, hash = HASH) => `/auth/confirm?token_hash=${hash}&type=${type}`

/** Puts the link in the (simulated) browser address bar as well, like a real click from an email. */
function openLink(path, options) {
  window.history.replaceState(null, '', path)
  return renderApp(path, options)
}

describe('AuthConfirmPage: confirmation links', () => {
  it('confirms the email, signs the user in and opens the dashboard', async () => {
    installFakeBackend()
    const { auth, router } = openLink(link('email'))
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })).toBeTruthy()
    expect(screen.getByText('Your email is confirmed. Welcome to ApplyMate AI!')).toBeTruthy()
    expect(currentUrl(router)).toBe('/dashboard')
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: HASH, type: 'email' })
  })

  it('removes the token from the address bar before contacting Supabase', async () => {
    installFakeBackend()
    let addressAtCall
    supabase.auth.verifyOtp.mockImplementationOnce(async () => {
      addressAtCall = `${window.location.pathname}${window.location.search}`
      supabase.auth.emit('SIGNED_IN', fakeSession())
      return { data: { session: fakeSession() }, error: null }
    })
    openLink(link('email'))
    await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })
    expect(addressAtCall).toBe('/auth/confirm')
    expect(window.location.href.includes(HASH)).toBe(false)
  })

  it('sends the one-time token only once, even though development mode runs effects twice', async () => {
    installFakeBackend()
    const { auth } = openLink(link('email'))
    await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1)
  })

  it('explains an expired or used link and offers a new one', async () => {
    supabase.auth.verifyOtp.mockResolvedValueOnce(failWith(apiError('otp_expired', 403)))
    renderApp(link('email'))
    expect(await screen.findByRole('heading', { name: 'Confirmation link expired' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('This link has expired or has already been used.')
    expect(screen.getByRole('link', { name: 'sign in' }).getAttribute('href')).toBe('/login')
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'ada@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Resend confirmation email' }))
    expect(await screen.findByText('If this address still needs confirming, a new link is on its way.')).toBeTruthy()
  })

  it.each([
    ['/auth/confirm', 'no parameters'],
    [`/auth/confirm?token_hash=${HASH}`, 'no type'],
    [`/auth/confirm?type=email`, 'no token'],
    [link('magiclink'), 'a type this app does not use'],
    [link('email', 'abc%3Cscript%3E'), 'a malformed token'],
  ])('refuses %s (%s) without contacting Supabase', async (path) => {
    const { auth } = renderApp(path)
    expect(await screen.findByRole('heading', { name: "This link isn't valid" })).toBeTruthy()
    expect(auth.verifyOtp).not.toHaveBeenCalled()
  })

  it('can try again after a connection problem, without the token in the URL', async () => {
    installFakeBackend()
    supabase.auth.verifyOtp.mockResolvedValueOnce(failWith(networkError()))
    const { auth, router } = renderApp(link('email'))
    expect(await screen.findByRole('heading', { name: "We couldn't check your link" })).toBeTruthy()
    expect(currentUrl(router)).toBe('/auth/confirm')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })).toBeTruthy()
    expect(auth.verifyOtp).toHaveBeenCalledTimes(2)
    expect(auth.verifyOtp).toHaveBeenLastCalledWith({ token_hash: HASH, type: 'email' })
  })
})

describe('AuthConfirmPage: password-reset links', () => {
  it('signs the user in for the reset and opens the new-password form', async () => {
    const { auth, router } = renderApp(link('recovery'))
    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeTruthy()
    expect(currentUrl(router)).toBe('/reset-password')
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: HASH, type: 'recovery' })
    expect(hasPasswordRecovery()).toBe(true)
  })

  it('sends an expired reset link back to "forgot password"', async () => {
    supabase.auth.verifyOtp.mockResolvedValueOnce(failWith(apiError('otp_expired', 403)))
    renderApp(link('recovery'))
    expect(await screen.findByRole('heading', { name: 'Reset link expired' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Request a new reset link' }).getAttribute('href')).toBe('/forgot-password')
    expect(hasPasswordRecovery()).toBe(false)
  })

  it('works when a reset link is opened while someone is already signed in', async () => {
    const { router } = renderApp(link('recovery'), { session: fakeSession({ access_token: 'older' }) })
    await waitFor(() => expect(currentUrl(router)).toBe('/reset-password'))
  })
})
