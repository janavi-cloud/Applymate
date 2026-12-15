import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { deferred, installFakeBackend } from '../test/fakeBackend'
import { apiError, failWith } from '../test/fakeSupabase'
import { currentUrl, renderApp } from '../test/renderApp'

const PASSWORD = 'Str0ng-passw0rd'

function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function fillValidForm() {
  fill('Full name', ' Ada Lovelace ')
  fill('Email address', 'ada@example.com')
  fill('Password', PASSWORD)
  fill('Confirm password', PASSWORD)
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

describe('RegisterPage', () => {
  it('shows every problem on submit, focuses the first one and sends nothing', async () => {
    const { auth } = renderApp('/register')
    await screen.findByRole('heading', { name: 'Create your account' })
    submit()
    expect(screen.getByText('Enter your full name.')).toBeTruthy()
    expect(screen.getByText('Enter your email address.')).toBeTruthy()
    expect(screen.getByText('Enter a password.')).toBeTruthy()
    expect(screen.getByText('Enter the password again.')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Full name'))
    expect(screen.getByLabelText('Full name').getAttribute('aria-invalid')).toBe('true')
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('checks a field when the user leaves it', async () => {
    renderApp('/register')
    const email = await screen.findByLabelText('Email address')
    fireEvent.change(email, { target: { value: 'ada@' } })
    expect(screen.queryByText(/valid email address/)).toBeNull()
    fireEvent.blur(email)
    expect(screen.getByText('Enter a valid email address, like name@example.com.')).toBeTruthy()
    expect(email.getAttribute('aria-describedby')).toBe('email-error')
  })

  it('explains the password rule and checks the confirmation', async () => {
    const { auth } = renderApp('/register')
    await screen.findByRole('heading', { name: 'Create your account' })
    expect(screen.getByText('At least 8 characters, with at least one letter and one number.')).toBeTruthy()
    fillValidForm()
    fill('Password', 'onlyletters')
    fill('Confirm password', 'different1')
    submit()
    expect(screen.getByText('Include at least one letter and one number.')).toBeTruthy()
    expect(screen.getByText('The passwords do not match.')).toBeTruthy()
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('uses the right autocomplete hints for password managers', async () => {
    renderApp('/register')
    expect((await screen.findByLabelText('Full name')).getAttribute('autocomplete')).toBe('name')
    expect(screen.getByLabelText('Email address').getAttribute('autocomplete')).toBe('email')
    expect(screen.getByLabelText('Password').getAttribute('autocomplete')).toBe('new-password')
    expect(screen.getByLabelText('Confirm password').getAttribute('autocomplete')).toBe('new-password')
  })

  it('shows and hides the password', async () => {
    renderApp('/register')
    const password = await screen.findByLabelText('Password')
    expect(password.getAttribute('type')).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(password.getAttribute('type')).toBe('text')
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(password.getAttribute('type')).toBe('password')
  })

  it('creates the account and asks the user to check their email', async () => {
    const { auth, router } = renderApp('/register')
    await screen.findByRole('heading', { name: 'Create your account' })
    fillValidForm()
    submit()
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeTruthy()
    expect(currentUrl(router)).toBe('/check-email') // the address is not put in the URL
    expect(screen.getByText('ada@example.com')).toBeTruthy()
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'ada@example.com',
      password: PASSWORD,
      options: { data: { full_name: 'Ada Lovelace' }, emailRedirectTo: `${window.location.origin}/auth/confirm` },
    })
    const stored = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })
    expect(stored.includes(PASSWORD)).toBe(false)
  })

  it('looks exactly the same when the address is already registered', async () => {
    async function pageTextAfterRegistering(existingAccount) {
      const { auth, unmount } = renderApp('/register')
      if (existingAccount) auth.signUp.mockResolvedValueOnce(failWith(apiError('user_already_exists', 422)))
      await screen.findByRole('heading', { name: 'Create your account' })
      fillValidForm()
      submit()
      await screen.findByRole('heading', { name: 'Check your email' })
      const text = document.body.textContent
      unmount()
      return text
    }
    const forNewAddress = await pageTextAfterRegistering(false)
    const forExistingAddress = await pageTextAfterRegistering(true)
    expect(forExistingAddress).toBe(forNewAddress)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows an error, keeps the name and email, and clears the passwords', async () => {
    const { auth } = renderApp('/register')
    auth.signUp.mockResolvedValueOnce(failWith(apiError('over_email_send_rate_limit', 429)))
    await screen.findByRole('heading', { name: 'Create your account' })
    fillValidForm()
    submit()
    expect((await screen.findByRole('alert')).textContent).toMatch('Too many attempts')
    expect(screen.getByLabelText('Full name').value).toBe(' Ada Lovelace ')
    expect(screen.getByLabelText('Email address').value).toBe('ada@example.com')
    expect(screen.getByLabelText('Password').value).toBe('')
    expect(screen.getByLabelText('Confirm password').value).toBe('')
  })

  it('cannot be submitted twice while sending', async () => {
    const { auth } = renderApp('/register')
    const pending = deferred()
    auth.signUp.mockReturnValueOnce(pending.promise)
    await screen.findByRole('heading', { name: 'Create your account' })
    fillValidForm()
    submit()
    const button = await screen.findByRole('button', { name: 'Creating account…' })
    expect(button.disabled).toBe(true)
    fireEvent.click(button)
    expect(auth.signUp).toHaveBeenCalledTimes(1)
    pending.resolve({ data: { user: {}, session: null }, error: null })
    await screen.findByRole('heading', { name: 'Check your email' })
  })

  it('goes straight to the dashboard if the project returns a session', async () => {
    installFakeBackend()
    const { auth, router } = renderApp('/register')
    auth.signUp.mockImplementationOnce(async () => {
      auth.emit('SIGNED_IN', { access_token: 't', user: { id: 'u', email: 'ada@example.com' } })
      return { data: { user: {}, session: { access_token: 't' } }, error: null }
    })
    await screen.findByRole('heading', { name: 'Create your account' })
    fillValidForm()
    submit()
    await waitFor(() => expect(currentUrl(router)).toBe('/dashboard'))
  })
})
