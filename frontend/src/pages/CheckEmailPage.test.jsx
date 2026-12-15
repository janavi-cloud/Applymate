import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { apiError, failWith, networkError } from '../test/fakeSupabase'
import { renderApp } from '../test/renderApp'

const resendButton = () => screen.getByRole('button', { name: 'Resend confirmation email' })
const NEUTRAL = 'If this address still needs confirming, a new link is on its way.'

describe('CheckEmailPage', () => {
  it('uses neutral wording and resends to the address from the register page', async () => {
    const { auth } = renderApp({ pathname: '/check-email', state: { email: 'ada@example.com' } })
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeTruthy()
    expect(screen.getByText(/isn't already registered, a confirmation link is on its way/)).toBeTruthy()
    expect(screen.queryByLabelText('Email address')).toBeNull()
    fireEvent.click(resendButton())
    expect(await screen.findByText(NEUTRAL)).toBeTruthy()
    expect(auth.resend).toHaveBeenCalledWith(expect.objectContaining({ type: 'signup', email: 'ada@example.com' }))
  })

  it('waits 60 seconds between resends', async () => {
    renderApp({ pathname: '/check-email', state: { email: 'ada@example.com' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Resend confirmation email' }))
    const waiting = await screen.findByRole('button', { name: 'Resend available in 60s' })
    expect(waiting.disabled).toBe(true)
    expect(await screen.findByRole('button', { name: 'Resend available in 59s' }, { timeout: 2500 })).toBeTruthy()
  })

  it('asks for the address when it is not known (e.g. after a reload)', async () => {
    const { auth } = renderApp('/check-email')
    expect(await screen.findByText(/If your address isn't already registered/)).toBeTruthy()
    fireEvent.click(resendButton())
    expect(screen.getByText('Enter your email address.')).toBeTruthy()
    expect(auth.resend).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'ada@example.com' } })
    fireEvent.click(resendButton())
    expect(await screen.findByText(NEUTRAL)).toBeTruthy()
  })

  it('stays neutral when the per-address email limit is hit (it would reveal the account)', async () => {
    const { auth } = renderApp({ pathname: '/check-email', state: { email: 'ada@example.com' } })
    auth.resend.mockResolvedValueOnce(failWith(apiError('over_email_send_rate_limit', 429)))
    fireEvent.click(await screen.findByRole('button', { name: 'Resend confirmation email' }))
    expect(await screen.findByText(NEUTRAL)).toBeTruthy()
  })

  it('shows the per-IP rate limit and connection problems', async () => {
    const { auth } = renderApp({ pathname: '/check-email', state: { email: 'ada@example.com' } })
    auth.resend.mockResolvedValueOnce(failWith(apiError('over_request_rate_limit', 429)))
    fireEvent.click(await screen.findByRole('button', { name: 'Resend confirmation email' }))
    expect((await screen.findByRole('alert')).textContent).toMatch('Too many attempts')
  })

  it('shows connection problems', async () => {
    const { auth } = renderApp({ pathname: '/check-email', state: { email: 'ada@example.com' } })
    auth.resend.mockResolvedValueOnce(failWith(networkError()))
    fireEvent.click(await screen.findByRole('button', { name: 'Resend confirmation email' }))
    expect((await screen.findByRole('alert')).textContent).toMatch("Can't reach the sign-in service")
  })
})
