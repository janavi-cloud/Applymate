import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useAuth } from '../hooks/useAuth'
import { api } from '../services/api'
import { hasPasswordRecovery } from '../services/passwordRecovery'
import { supabase } from '../services/supabaseClient'
import { installFakeBackend } from '../test/fakeBackend'
import { fakeSession } from '../test/fakeSupabase'
import AuthProvider from './AuthProvider'

function Probe() {
  const { status, user, session, signOutReason, signOut } = useAuth()
  return (
    <>
      <p>{`status:${status} user:${user?.email ?? 'none'} reason:${signOutReason ?? 'none'}`}</p>
      <p>{`token:${session?.access_token ?? 'none'}`}</p>
      <button type="button" onClick={signOut}>
        sign out
      </button>
    </>
  )
}

async function clickSignOut() {
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'sign out' })))
}

function renderProbe({ session = null, hold = false } = {}) {
  supabase.auth.setInitialSession(session, { hold })
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )
}

describe('AuthProvider', () => {
  it('is loading until supabase-js has read the saved session', () => {
    renderProbe({ hold: true })
    expect(screen.getByText(/status:loading/)).toBeTruthy()
    act(() => supabase.auth.emit('INITIAL_SESSION', null))
    expect(screen.getByText(/status:signedOut user:none/)).toBeTruthy()
  })

  it('restores a saved session (persistence across reloads)', () => {
    renderProbe({ session: fakeSession() })
    expect(screen.getByText('status:signedIn user:ada@example.com reason:none')).toBeTruthy()
  })

  it('follows sign-in, token refresh and sign-out events, including from other tabs', () => {
    renderProbe()
    act(() => supabase.auth.emit('SIGNED_IN', fakeSession()))
    expect(screen.getByText(/status:signedIn/)).toBeTruthy()
    act(() => supabase.auth.emit('TOKEN_REFRESHED', fakeSession({ access_token: 'new' })))
    expect(screen.getByText('token:new')).toBeTruthy()
    act(() => supabase.auth.emit('SIGNED_OUT', null)) // e.g. signed out in another tab
    expect(screen.getByText('status:signedOut user:none reason:none')).toBeTruthy()
  })

  it('marks a password-recovery visit and clears it on sign-out', () => {
    renderProbe()
    act(() => supabase.auth.emit('PASSWORD_RECOVERY', fakeSession()))
    expect(hasPasswordRecovery()).toBe(true)
    act(() => supabase.auth.emit('SIGNED_OUT', null))
    expect(hasPasswordRecovery()).toBe(false)
  })

  it('signs out of this browser with the reason "signed_out"', async () => {
    renderProbe({ session: fakeSession() })
    await clickSignOut()
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(screen.getByText('status:signedOut user:none reason:signed_out')).toBeTruthy()
  })

  it('signs out with the reason "expired" when the backend keeps refusing the session', async () => {
    renderProbe({ session: fakeSession() })
    supabase.auth.refreshSession.mockResolvedValueOnce({ data: { session: null }, error: new Error('refused') })
    installFakeBackend({ 'GET /api/profile/me': () => ({ status: 401, data: { detail: 'Not authenticated' } }) })
    await act(async () => {
      await expect(api.get('/api/profile/me')).rejects.toBeTruthy()
    })
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(screen.getByText('status:signedOut user:none reason:expired')).toBeTruthy()
  })

  it('clears the reason on the next sign-in', async () => {
    renderProbe({ session: fakeSession() })
    await clickSignOut()
    act(() => supabase.auth.emit('SIGNED_IN', fakeSession()))
    expect(screen.getByText(/reason:none/)).toBeTruthy()
  })

  it('stops listening when unmounted', () => {
    const { unmount } = renderProbe()
    expect(supabase.auth.listenerCount()).toBe(1)
    unmount()
    expect(supabase.auth.listenerCount()).toBe(0)
  })

  it('useAuth needs the provider', () => {
    function Bare() {
      useAuth()
      return null
    }
    expect(() => render(<Bare />)).toThrow(/inside <AuthProvider>/)
  })
})
