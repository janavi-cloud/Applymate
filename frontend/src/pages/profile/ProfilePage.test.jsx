import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { supabase } from '../../services/supabaseClient'
import { deferred } from '../../test/fakeBackend'
import { bodyOf, createProfileStore, emptyProfile, installProfileApi, labelText, requestsTo } from '../../test/fakeProfileApi'
import { TEST_USER, fakeSession } from '../../test/fakeSupabase'
import { renderApp } from '../../test/renderApp'

function seeded(profile = {}) {
  const store = createProfileStore()
  store.seed(TEST_USER, { profile: { full_name: 'Ada Lovelace', ...profile } })
  return store
}

async function openProfile(entry = '/profile', options = {}) {
  const api = installProfileApi(options)
  const view = renderApp(entry, { session: fakeSession() })
  await screen.findByRole('heading', { name: 'Personal information' })
  return { ...api, ...view }
}

const input = (label) => screen.getByLabelText(labelText(label))
const type = (label, value) => fireEvent.change(input(label), { target: { value } })
const card = (name) => screen.getByRole('region', { name })
const save = (name) => fireEvent.click(screen.getByRole('button', { name }))

describe('My profile page', () => {
  it('shows "Loading…", then the saved values in the three cards (P-1)', async () => {
    const store = seeded({ phone: '+91 98765 43210', current_ctc: 450000, notice_period: 30, linkedin_url: 'https://www.linkedin.com/in/ada' })
    const reply = deferred()
    installProfileApi({ store, overrides: { 'GET /api/profile/me': () => reply.promise } })
    renderApp('/profile', { session: fakeSession() })
    expect(await screen.findByText('Loading…')).toBeTruthy()
    await act(async () => reply.resolve({ status: 200, data: store.forUser(TEST_USER).profile }))

    expect((await screen.findByLabelText(labelText('Full name'))).value).toBe('Ada Lovelace')
    expect(input('Phone number').value).toBe('+91 98765 43210')
    expect(input('Current CTC (per year)').value).toBe('450000')
    expect(input('Notice period (days)').value).toBe('30')
    expect(input('Currency').value).toBe('INR')
    expect(input('LinkedIn profile').value).toBe('https://www.linkedin.com/in/ada')
    expect(card('Personal information')).toBeTruthy()
    expect(card('Salary and notice period')).toBeTruthy()
    expect(card('Social and professional links')).toBeTruthy()
  })

  it('shows a load error with its reference and recovers with "Try again" (P-2)', async () => {
    let fail = true
    const store = seeded()
    installProfileApi({
      store,
      overrides: {
        'GET /api/profile/me': () =>
          fail
            ? { status: 503, data: { detail: 'Service temporarily unavailable', request_id: 'req-9' } }
            : { status: 200, data: store.forUser(TEST_USER).profile },
      },
    })
    renderApp('/profile', { session: fakeSession() })
    expect((await screen.findByRole('alert')).textContent).toBe(
      "We couldn't load your profile. Service temporarily unavailable (Reference: req-9)",
    )
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Personal information' })).toBeTruthy()
  })

  it('saves only the changed field, shows success and refreshes completion (P-3, P-12)', async () => {
    const { requests } = await openProfile('/profile', { store: seeded() })
    await screen.findByRole('progressbar', { name: 'Profile completion' })
    const statsBefore = requestsTo(requests, 'GET /api/dashboard/stats').length

    type('Phone number', ' +91 98765 43210 ')
    expect(within(card('Personal information')).getByText('Unsaved changes')).toBeTruthy()
    save('Save personal information')

    expect(await within(card('Personal information')).findByText('Personal information saved.')).toBeTruthy()
    const puts = requestsTo(requests, 'PUT /api/profile/me')
    expect(puts).toHaveLength(1)
    expect(bodyOf(puts[0])).toEqual({ phone: '+91 98765 43210' })
    expect(input('Phone number').value).toBe('+91 98765 43210')
    expect(within(card('Personal information')).queryByText('Unsaved changes')).toBeNull()
    await waitFor(() => expect(requestsTo(requests, 'GET /api/dashboard/stats').length).toBeGreaterThan(statsBefore))
  })

  it('sends nothing when nothing changed (P-4)', async () => {
    const { requests } = await openProfile('/profile', { store: seeded({ location: 'Chennai' }) })
    type('Location', 'Chennai  ')
    save('Save personal information')
    expect(await screen.findByText('No changes to save.')).toBeTruthy()
    expect(requestsTo(requests, 'PUT /api/profile/me')).toEqual([])
    expect(input('Location').value).toBe('Chennai')
  })

  it('clears a field by sending null (P-5)', async () => {
    const store = seeded({ location: 'Chennai' })
    const { requests } = await openProfile('/profile', { store })
    type('Location', '')
    save('Save personal information')
    await screen.findByText('Personal information saved.')
    expect(bodyOf(requestsTo(requests, 'PUT /api/profile/me')[0])).toEqual({ location: null })
    expect(store.forUser(TEST_USER).profile.location).toBe(null)
  })

  it('checks values before sending and focuses the first invalid field (P-6)', async () => {
    const { requests } = await openProfile('/profile', { store: seeded() })
    type('Full name', ' ')
    type('Contact email', 'ada@@example')
    type('Total experience (years)', '2.55')
    save('Save personal information')
    expect(await screen.findByText('Enter your full name.')).toBeTruthy()
    expect(screen.getByText('Enter a valid email address, like name@example.com.')).toBeTruthy()
    expect(screen.getByText('Use at most one digit after the decimal point.')).toBeTruthy()
    expect(document.activeElement).toBe(input('Full name'))

    type('Notice period (days)', '366')
    type('Current CTC (per year)', '1234567890123')
    save('Save salary and notice period')
    expect(await screen.findByText('Enter a number from 0 to 365.')).toBeTruthy()
    expect(screen.getByText('Use at most 12 digits before the decimal point.')).toBeTruthy()

    type('LinkedIn profile', 'ftp://example.com')
    save('Save links')
    expect(await screen.findByText('Enter the full address, starting with https://')).toBeTruthy()
    expect(input('LinkedIn profile').getAttribute('aria-invalid')).toBe('true')
    expect(requestsTo(requests, 'PUT /api/profile/me')).toEqual([])
  })

  it('shows an API validation error under its field and clears it on edit (P-7)', async () => {
    const { requests } = await openProfile('/profile', {
      store: seeded(),
      overrides: {
        'PUT /api/profile/me': () => ({
          status: 422,
          data: {
            detail: [{ type: 'string_pattern_mismatch', loc: ['body', 'linkedin_url'], msg: 'String should match pattern' }],
            code: 'validation_error',
          },
        }),
      },
    })
    type('LinkedIn profile', 'https://www.linkedin.com/in/ada')
    save('Save links')
    expect(await screen.findByText("This value isn't in the expected format.")).toBeTruthy()
    expect(document.activeElement).toBe(input('LinkedIn profile'))
    expect(requestsTo(requests, 'PUT /api/profile/me')).toHaveLength(1)
    type('LinkedIn profile', 'https://www.linkedin.com/in/ada-l')
    expect(screen.queryByText("This value isn't in the expected format.")).toBeNull()
  })

  it('shows the amount as rupees and LPA, or in the chosen currency (P-8)', async () => {
    await openProfile('/profile', { store: seeded() })
    type('Current CTC (per year)', '450000')
    expect(screen.getByText('₹4,50,000 a year (4.5 LPA)')).toBeTruthy()
    fireEvent.change(input('Currency'), { target: { value: 'USD' } })
    expect(screen.getByText('$450,000 a year')).toBeTruthy()
  })

  it('keeps a saved currency that is not in the list and never sends it unchanged (P-9)', async () => {
    const { requests } = await openProfile('/profile', { store: seeded({ salary_currency: 'JPY' }) })
    expect(input('Currency').value).toBe('JPY')
    expect(within(input('Currency')).getByRole('option', { name: 'JPY' })).toBeTruthy()
    type('Notice period (days)', '45')
    save('Save salary and notice period')
    await screen.findByText('Salary and notice period saved.')
    expect(bodyOf(requestsTo(requests, 'PUT /api/profile/me')[0])).toEqual({ notice_period: 45 })
  })

  it('focuses the field named in the URL hash (P-10)', async () => {
    await openProfile('/profile#phone', { store: seeded() })
    await waitFor(() => expect(document.activeElement).toBe(input('Phone number')))
  })

  it.each(['/profile#settings', '/profile#%E0%A4%A'])('ignores a hash that is not a profile field: %s (P-11)', async (entry) => {
    await openProfile(entry, { store: seeded() })
    await screen.findByLabelText(labelText('Full name'))
    expect(document.activeElement).toBe(document.body)
  })

  it('blocks a second save while the first is running (P-13)', async () => {
    const reply = deferred()
    const store = seeded()
    const { requests } = await openProfile('/profile', { store, overrides: { 'PUT /api/profile/me': () => reply.promise } })
    type('Location', 'Pune')
    save('Save personal information')
    const busy = await screen.findByRole('button', { name: 'Saving…' })
    expect(busy.disabled).toBe(true)
    expect(input('Location').closest('fieldset').disabled).toBe(true)
    fireEvent.click(busy)
    expect(requestsTo(requests, 'PUT /api/profile/me')).toHaveLength(1)
    await act(async () => reply.resolve({ status: 200, data: { ...store.forUser(TEST_USER).profile, location: 'Pune' } }))
    expect(await screen.findByText('Personal information saved.')).toBeTruthy()
  })

  it('links saved web addresses safely (P-14, SEC-6)', async () => {
    await openProfile('/profile', {
      store: seeded({ linkedin_url: 'https://www.linkedin.com/in/ada', github_url: 'javascript:alert(1)' }),
    })
    const link = screen.getByRole('link', { name: /Open saved linkedin profile/ })
    expect(link.getAttribute('href')).toBe('https://www.linkedin.com/in/ada')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(screen.queryByRole('link', { name: /Open saved github profile/ })).toBeNull()
  })

  it('changes the contact email only, never the sign-in email (D6)', async () => {
    const store = createProfileStore()
    store.seed(TEST_USER, { profile: emptyProfile(TEST_USER, { full_name: 'Ada Lovelace' }) })
    const { requests } = await openProfile('/profile', { store })
    expect(screen.getByText(/Your sign-in email \(ada@example\.com\) doesn't change here/)).toBeTruthy()
    type('Contact email', 'ada.jobs@example.com')
    save('Save personal information')
    await screen.findByText('Personal information saved.')

    expect(bodyOf(requestsTo(requests, 'PUT /api/profile/me')[0])).toEqual({ email: 'ada.jobs@example.com' })
    expect(supabase.auth.updateUser).not.toHaveBeenCalled()
    expect(screen.getByTitle('ada@example.com')).toBeTruthy()
    expect(supabase.auth.currentSession.user.email).toBe('ada@example.com')
  })
})
