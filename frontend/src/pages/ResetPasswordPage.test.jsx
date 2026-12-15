import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RECOVERY_WINDOW_MS, hasPasswordRecovery, markPasswordRecovery } from '../services/passwordRecovery'
import { installFakeBackend } from '../test/fakeBackend'
import { apiError, failWith, fakeSession, weakPasswordError } from '../test/fakeSupabase'
import { currentUrl, renderApp } from '../test/renderApp'

const NEW_PASSWORD = 'N3w-passw0rd'

function choose(password, confirmation = password) {
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: password } })
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: confirmation } })
  fireEvent.click(screen.getByRole('button', { name: 'Save new password' }))
}

const INSTRUCTIONS = /open the reset link from your email in this browser tab/

describe('ResetPasswordPage', () => {
  it('only explains what to do when not opened from a reset link', async () => {
    renderApp('/reset-password', { session: fakeSession() })
    expect(await screen.findByText(INSTRUCTIONS)).toBeTruthy()
    expect(screen.queryByLabelText('New password')).toBeNull()
    expect(screen.getByRole('link', { name: 'Request a reset link' }).getAttribute('href')).toBe('/forgot-password')
  })

  it('needs a session as well as the reset-link flag', async () => {
    markPasswordRecovery()
    renderApp('/reset-password')
    expect(await screen.findByText(INSTRUCTIONS)).toBeTruthy()
  })

  it('ignores a reset-link flag older than 15 minutes', async () => {
    markPasswordRecovery(Date.now() - RECOVERY_WINDOW_MS - 1)
    renderApp('/reset-password', { session: fakeSession() })
    expect(await screen.findByText(INSTRUCTIONS)).toBeTruthy()
  })

  it('checks the new password before saving', async () => {
    markPasswordRecovery()
    const { auth } = renderApp('/reset-password', { session: fakeSession() })
    await screen.findByRole('heading', { name: 'Choose a new password' })
    choose('short1', 'short2')
    expect(screen.getByText('Use at least 8 characters.')).toBeTruthy()
    expect(screen.getByText('The passwords do not match.')).toBeTruthy()
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  it('saves the new password and opens the dashboard', async () => {
    installFakeBackend()
    markPasswordRecovery()
    const { auth, router } = renderApp('/reset-password', { session: fakeSession() })
    await screen.findByRole('heading', { name: 'Choose a new password' })
    choose(NEW_PASSWORD)
    expect(await screen.findByText('Your password has been updated.')).toBeTruthy()
    expect(currentUrl(router)).toBe('/dashboard')
    expect(auth.updateUser).toHaveBeenCalledWith({ password: NEW_PASSWORD })
    expect(hasPasswordRecovery()).toBe(false)
    const stored = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })
    expect(stored.includes(NEW_PASSWORD)).toBe(false)
  })

  it('asks for a different password when it is the current one', async () => {
    markPasswordRecovery()
    const { auth } = renderApp('/reset-password', { session: fakeSession() })
    auth.updateUser.mockResolvedValueOnce(failWith(apiError('same_password', 422)))
    await screen.findByRole('heading', { name: 'Choose a new password' })
    choose(NEW_PASSWORD)
    expect((await screen.findByRole('alert')).textContent).toBe('Choose a password different from your current one.')
    expect(screen.getByLabelText('New password').value).toBe('')
    expect(hasPasswordRecovery()).toBe(true)
  })

  it('shows Supabase’s password-policy reasons', async () => {
    markPasswordRecovery()
    const { auth } = renderApp('/reset-password', { session: fakeSession() })
    auth.updateUser.mockResolvedValueOnce(failWith(weakPasswordError(['characters'])))
    await screen.findByRole('heading', { name: 'Choose a new password' })
    choose(NEW_PASSWORD)
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Choose a stronger password: include at least one letter and one number.',
    )
  })
})
