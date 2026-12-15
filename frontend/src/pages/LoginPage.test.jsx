import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { installFakeBackend } from '../test/fakeBackend'
import { apiError, failWith, networkError } from '../test/fakeSupabase'
import { currentUrl, renderApp } from '../test/renderApp'

function signInWith(email, password) {
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

describe('LoginPage', () => {
  it('asks for both fields and sends nothing until they are filled', async () => {
    const { auth } = renderApp('/login')
    await screen.findByRole('heading', { name: 'Sign in' })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByText('Enter your email address.')).toBeTruthy()
    expect(screen.getByText('Enter your password.')).toBeTruthy()
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('accepts any existing password (no new-password rules at sign-in)', async () => {
    installFakeBackend()
    const { auth } = renderApp('/login')
    await screen.findByRole('heading', { name: 'Sign in' })
    signInWith('ada@example.com', 'short')
    await waitFor(() => expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'short' }))
  })

  it('signs in and opens the dashboard', async () => {
    installFakeBackend()
    const { router } = renderApp('/login')
    await screen.findByRole('heading', { name: 'Sign in' })
    signInWith(' ada@example.com ', 'Str0ng-passw0rd')
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })).toBeTruthy()
    expect(currentUrl(router)).toBe('/dashboard')
  })

  it('returns to the page the user first asked for', async () => {
    installFakeBackend()
    const { router } = renderApp('/dashboard?view=1')
    await screen.findByRole('heading', { name: 'Sign in' })
    expect(currentUrl(router)).toBe('/login?next=%2Fdashboard%3Fview%3D1')
    signInWith('ada@example.com', 'Str0ng-passw0rd')
    await waitFor(() => expect(currentUrl(router)).toBe('/dashboard?view=1'))
  })

  it('gives one message for a wrong password or an unknown email, and clears the password', async () => {
    const { auth, router } = renderApp('/login')
    auth.signInWithPassword.mockResolvedValueOnce(failWith(apiError('invalid_credentials')))
    await screen.findByRole('heading', { name: 'Sign in' })
    signInWith('ada@example.com', 'Wrong-passw0rd')
    expect((await screen.findByRole('alert')).textContent).toBe('Email or password is incorrect.')
    expect(screen.getByLabelText('Email address').value).toBe('ada@example.com')
    expect(screen.getByLabelText('Password').value).toBe('')
    expect(screen.queryByText('Enter your password.')).toBeNull()
    expect(currentUrl(router)).toBe('/login')
  })

  it('offers a new confirmation email when the address is not confirmed yet', async () => {
    const { auth } = renderApp('/login')
    auth.signInWithPassword.mockResolvedValueOnce(failWith(apiError('email_not_confirmed')))
    await screen.findByRole('heading', { name: 'Sign in' })
    signInWith(' ada@example.com', 'Str0ng-passw0rd')
    expect(await screen.findByText(/Please confirm your email address first/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Resend confirmation email' }))
    expect(await screen.findByText('If this address still needs confirming, a new link is on its way.')).toBeTruthy()
    expect(auth.resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'ada@example.com',
      options: { emailRedirectTo: `${window.location.origin}/auth/confirm` },
    })
    const wait = screen.getByRole('button', { name: /Resend available in \d+s/ })
    expect(wait.disabled).toBe(true)
  })

  it('explains connection problems', async () => {
    const { auth } = renderApp('/login')
    auth.signInWithPassword.mockResolvedValueOnce(failWith(networkError()))
    await screen.findByRole('heading', { name: 'Sign in' })
    signInWith('ada@example.com', 'Str0ng-passw0rd')
    expect((await screen.findByRole('alert')).textContent).toMatch("Can't reach the sign-in service")
  })

  it('links to password reset and registration', async () => {
    renderApp('/login')
    await screen.findByRole('heading', { name: 'Sign in' })
    expect(screen.getByRole('link', { name: 'Forgot password?' }).getAttribute('href')).toBe('/forgot-password')
    expect(screen.getByRole('link', { name: 'Create an account' }).getAttribute('href')).toBe('/register')
  })
})
