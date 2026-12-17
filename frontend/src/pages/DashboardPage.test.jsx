import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PROFILE, deferred, installFakeBackend } from '../test/fakeBackend'
import { supabase } from '../services/supabaseClient'
import { fakeSession } from '../test/fakeSupabase'
import { currentUrl, renderApp } from '../test/renderApp'

const unavailable = { status: 503, data: { detail: 'Service temporarily unavailable', request_id: 'req-42' } }

describe('DashboardPage', () => {
  it('shows the signed-in user’s own profile and completion from the backend', async () => {
    const requests = installFakeBackend()
    renderApp('/dashboard', { session: fakeSession() })
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })).toBeTruthy()

    const profile = screen.getByRole('heading', { name: 'Your profile' }).closest('section')
    expect(within(profile).getByText('Ada Lovelace')).toBeTruthy()
    expect(within(profile).getByText('ada@example.com')).toBeTruthy()
    expect(within(profile).getByText(new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(new Date(PROFILE.created_at)))).toBeTruthy()

    const completion = screen.getByRole('heading', { name: 'Profile completion' }).closest('section')
    expect(await within(completion).findByText('15%')).toBeTruthy()
    expect(within(completion).getByText('2 of 13 complete')).toBeTruthy()
    expect(within(completion).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('15')
    expect(within(completion).getByText('At least one skill')).toBeTruthy()

    // Only the token identifies the user: GET requests, no body, no user id.
    expect(requests.every((r) => r.authorization === 'Bearer test-access-token' && r.data === null)).toBe(true)
    expect(new Set(requests.map((r) => r.key))).toEqual(new Set(['GET /api/profile/me', 'GET /api/dashboard/stats']))
  })

  it('links to the profile pages: Edit profile and each missing item (C-5)', async () => {
    installFakeBackend()
    renderApp('/dashboard', { session: fakeSession() })
    const profile = (await screen.findByRole('heading', { name: 'Your profile' })).closest('section')
    expect((await within(profile).findByRole('link', { name: 'Edit profile' })).getAttribute('href')).toBe('/profile')
    const completion = screen.getByRole('heading', { name: 'Profile completion' }).closest('section')
    expect((await within(completion).findByRole('link', { name: 'Phone number' })).getAttribute('href')).toBe('/profile#phone')
    expect(within(completion).getByRole('link', { name: 'At least one skill' }).getAttribute('href')).toBe('/profile/skills')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current')).toBe('page')
    expect(within(nav).getByRole('link', { name: 'Profile' }).getAttribute('href')).toBe('/profile')
  })

  it('shows the user’s email in the header', async () => {
    installFakeBackend()
    renderApp('/dashboard', { session: fakeSession() })
    expect(await screen.findByTitle('ada@example.com')).toBeTruthy()
  })

  it('shows loading states, then the data', async () => {
    const profileReply = deferred()
    installFakeBackend({ 'GET /api/profile/me': () => profileReply.promise })
    renderApp('/dashboard', { session: fakeSession() })
    const profile = (await screen.findByRole('heading', { name: 'Your profile' })).closest('section')
    expect(within(profile).getByText('Loading…')).toBeTruthy()
    await act(async () => profileReply.resolve({ status: 200, data: PROFILE }))
    expect(await within(profile).findByText('Ada Lovelace')).toBeTruthy()
  })

  it('shows an error with a reference and recovers with "Try again"', async () => {
    let fail = true
    installFakeBackend({ 'GET /api/profile/me': () => (fail ? unavailable : { status: 200, data: PROFILE }) })
    renderApp('/dashboard', { session: fakeSession() })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(
      "We couldn't load your profile. Service temporarily unavailable (Reference: req-42)",
    )
    // The other card still works.
    expect(await screen.findByText('15%')).toBeTruthy()
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says so when the name has not been added', async () => {
    installFakeBackend({ 'GET /api/profile/me': () => ({ status: 200, data: { ...PROFILE, full_name: null } }) })
    renderApp('/dashboard', { session: fakeSession() })
    expect(await screen.findByText('Not added yet')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeTruthy()
  })

  it('shows a one-time notice and removes it from the history entry', async () => {
    installFakeBackend()
    const { router } = renderApp(
      { pathname: '/dashboard', state: { notice: 'Your password has been updated.' } },
      { session: fakeSession() },
    )
    expect(await screen.findByText('Your password has been updated.')).toBeTruthy()
    await waitFor(() => expect(router.state.location.state).toBeNull())
    expect(screen.getByText('Your password has been updated.')).toBeTruthy()
  })
})

describe('Sign out', () => {
  it('signs out of this browser and shows the login page', async () => {
    installFakeBackend()
    const { auth, router } = renderApp('/dashboard', { session: fakeSession() })
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(await screen.findByText("You've signed out.")).toBeTruthy()
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(router.state.location.pathname).toBe('/login')

    // The dashboard can't be reached again without signing in.
    await act(() => router.navigate('/dashboard'))
    expect(currentUrl(router)).toBe('/login?next=%2Fdashboard')
  })

  it('ends the session when the backend keeps refusing it', async () => {
    installFakeBackend({ 'GET /api/profile/me': () => ({ status: 401, data: { detail: 'Not authenticated' } }) })
    supabase.auth.refreshSession.mockResolvedValue({ data: { session: null }, error: new Error('refused') })
    const { auth } = renderApp('/dashboard', { session: fakeSession() })
    expect(await screen.findByText('Your session has ended. Please sign in again.')).toBeTruthy()
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
})
