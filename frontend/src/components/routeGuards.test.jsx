import { act, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { installFakeBackend } from '../test/fakeBackend'
import { fakeSession } from '../test/fakeSupabase'
import { currentUrl, renderApp } from '../test/renderApp'

describe('protected pages', () => {
  it('send signed-out visitors to the login page, remembering where they were going', async () => {
    const { router } = renderApp('/dashboard')
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(currentUrl(router)).toBe('/login?next=%2Fdashboard')
  })

  it('show a loader while the session is read, then the page', async () => {
    installFakeBackend()
    const { auth } = renderApp('/dashboard', { session: fakeSession(), holdInitialSession: true })
    expect(screen.getByText('Checking your session…')).toBeTruthy()
    act(() => auth.emit('INITIAL_SESSION', fakeSession()))
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })).toBeTruthy()
  })

  it('open for signed-in users', async () => {
    installFakeBackend()
    const { router } = renderApp('/dashboard', { session: fakeSession() })
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })).toBeTruthy()
    expect(currentUrl(router)).toBe('/dashboard')
  })

  it('close as soon as the user is signed out elsewhere (another tab)', async () => {
    installFakeBackend()
    const { router, auth } = renderApp('/dashboard', { session: fakeSession() })
    await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })
    act(() => auth.emit('SIGNED_OUT', null))
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(currentUrl(router)).toBe('/login?next=%2Fdashboard')
  })
})

describe('sign-in pages', () => {
  it.each(['/login', '/register', '/forgot-password'])('send signed-in users from %s to the dashboard', async (path) => {
    installFakeBackend()
    const { router } = renderApp(path, { session: fakeSession() })
    await waitFor(() => expect(currentUrl(router)).toBe('/dashboard'))
  })

  it('honour a safe ?next', async () => {
    installFakeBackend()
    const { router } = renderApp('/login?next=%2Fdashboard%3Ftab%3D2', { session: fakeSession() })
    await waitFor(() => expect(currentUrl(router)).toBe('/dashboard?tab=2'))
  })

  it.each(['https%3A%2F%2Fevil.example%2F', '%2F%2Fevil.example', 'javascript%3Aalert(1)'])(
    'ignore an unsafe ?next=%s',
    async (next) => {
      installFakeBackend()
      const { router } = renderApp(`/login?next=${next}`, { session: fakeSession() })
      await waitFor(() => expect(currentUrl(router)).toBe('/dashboard'))
    },
  )
})

describe('home page', () => {
  it('goes to the dashboard when signed in', async () => {
    installFakeBackend()
    const { router } = renderApp('/', { session: fakeSession() })
    await waitFor(() => expect(currentUrl(router)).toBe('/dashboard'))
  })

  it('goes to the login page when signed out', async () => {
    const { router } = renderApp('/')
    await waitFor(() => expect(currentUrl(router)).toBe('/login'))
  })

  it('forwards an email link that landed on "/" to the confirm page', async () => {
    installFakeBackend()
    const hash = 'b'.repeat(56)
    const { auth, router } = renderApp(`/?token_hash=${hash}&type=email`)
    await waitFor(() => expect(currentUrl(router)).toBe('/dashboard'))
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: hash, type: 'email' })
  })
})

describe('unknown pages', () => {
  it('show the 404 page', async () => {
    renderApp('/no-such-page')
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy()
  })
})
