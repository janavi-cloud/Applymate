// The Phase 4 acceptance criterion, end to end in the browser app (fake
// Supabase and backend): a newly registered user can log in, open their own
// dashboard, log out and log in again without losing their profile.
import { act, fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { supabase } from '../services/supabaseClient'
import { PROFILE, installFakeBackend } from './fakeBackend'
import { fakeSession } from './fakeSupabase'
import { currentUrl, renderApp } from './renderApp'

const PASSWORD = 'Str0ng-passw0rd'
const HASH = 'd'.repeat(56)

function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

describe('new user journey', () => {
  it('register → confirm email → dashboard → sign out → sign in → same profile', async () => {
    // The backend keeps the profile that the sign-up trigger created from the registered name.
    let savedProfile = null
    const requests = installFakeBackend({
      'GET /api/profile/me': () => ({ status: 200, data: savedProfile }),
    })
    supabase.auth.signUp.mockImplementationOnce(async ({ options }) => {
      savedProfile = { ...PROFILE, full_name: options.data.full_name }
      return { data: { user: { id: PROFILE.id }, session: null }, error: null }
    })

    // 1. Register.
    const { router } = renderApp('/register')
    await screen.findByRole('heading', { name: 'Create your account' })
    fill('Full name', 'Grace Hopper')
    fill('Email address', 'ada@example.com')
    fill('Password', PASSWORD)
    fill('Confirm password', PASSWORD)
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await screen.findByRole('heading', { name: 'Check your email' })

    // 2. Open the confirmation link from the email.
    await act(() => router.navigate(`/auth/confirm?token_hash=${HASH}&type=email`))
    expect(await screen.findByRole('heading', { name: 'Welcome, Grace Hopper' })).toBeTruthy()
    expect(currentUrl(router)).toBe('/dashboard')

    // 3. Sign out.
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByText("You've signed out.")).toBeTruthy()

    // 4. Sign in again: the same profile is there.
    fill('Email address', 'ada@example.com')
    fill('Password', PASSWORD)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('heading', { name: 'Welcome, Grace Hopper' })).toBeTruthy()
    expect(currentUrl(router)).toBe('/dashboard')

    // Every backend call carried the token and nothing else identifying the user.
    expect(requests.length).toBeGreaterThan(0)
    expect(requests.every((r) => r.authorization === 'Bearer test-access-token' && r.data === null)).toBe(true)
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('a reload keeps the user signed in', async () => {
    installFakeBackend()
    // supabase-js finds the saved session in localStorage on load.
    renderApp('/dashboard', { session: fakeSession() })
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })).toBeTruthy()
  })
})
