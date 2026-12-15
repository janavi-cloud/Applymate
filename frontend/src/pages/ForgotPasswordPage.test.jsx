import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { apiError, failWith, networkError } from '../test/fakeSupabase'
import { renderApp } from '../test/renderApp'

async function requestFor(email) {
  fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: email } })
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
}

const NEUTRAL = /If an account exists for/

describe('ForgotPasswordPage', () => {
  it('validates the address before sending', async () => {
    const { auth } = renderApp('/forgot-password')
    await requestFor('not-an-email')
    expect(screen.getByText('Enter a valid email address, like name@example.com.')).toBeTruthy()
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled()
  })

  it('sends a reset link to the confirm page and answers neutrally', async () => {
    const { auth } = renderApp('/forgot-password')
    await requestFor(' ada@example.com ')
    expect(await screen.findByText(NEUTRAL)).toBeTruthy()
    expect(screen.getByText('ada@example.com')).toBeTruthy()
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('ada@example.com', {
      redirectTo: `${window.location.origin}/auth/confirm`,
    })
  })

  it.each([
    ['over_email_send_rate_limit', 429],
    ['email_address_not_authorized', 400],
    ['unexpected_failure', 500],
  ])('gives the same answer when Supabase fails with %s (could reveal an account)', async (code, status) => {
    const { auth } = renderApp('/forgot-password')
    auth.resetPasswordForEmail.mockResolvedValueOnce(failWith(apiError(code, status)))
    await requestFor('ada@example.com')
    expect(await screen.findByText(NEUTRAL)).toBeTruthy()
  })

  it('shows the per-IP rate limit', async () => {
    const { auth } = renderApp('/forgot-password')
    auth.resetPasswordForEmail.mockResolvedValueOnce(failWith(apiError('over_request_rate_limit', 429)))
    await requestFor('ada@example.com')
    expect((await screen.findByRole('alert')).textContent).toMatch('Too many attempts')
    expect(screen.queryByText(NEUTRAL)).toBeNull()
  })

  it('shows connection problems', async () => {
    const { auth } = renderApp('/forgot-password')
    auth.resetPasswordForEmail.mockResolvedValueOnce(failWith(networkError()))
    await requestFor('ada@example.com')
    expect((await screen.findByRole('alert')).textContent).toMatch("Can't reach the sign-in service")
  })

  it('lets the user try a different address', async () => {
    renderApp('/forgot-password')
    await requestFor('ada@example.com')
    fireEvent.click(await screen.findByRole('button', { name: 'Use a different email address' }))
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeTruthy()
  })
})
