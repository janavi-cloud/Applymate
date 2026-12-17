// The Phase 5 acceptance criterion end to end in the browser app (fake Supabase
// and a stateful fake API): a user fills in every section, and the same data
// is shown after a refresh and after signing in again. A second user sees none
// of it. Also checks what the browser sends and keeps (plan §6.2–§6.3).
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '../services/supabaseClient'
import { updateRecord } from '../services/profileService'
import { FORM_FIELDS } from '../utils/profileFormat'
import { USER_B, bodyOf, createProfileStore, installProfileApi, labelText, requestsTo } from './fakeProfileApi'
import { TEST_USER, fakeSession } from './fakeSupabase'
import { currentUrl, renderApp } from './renderApp'

const PERSONAL = {
  'Full name': 'Ada Lovelace',
  'Phone number': '+91 98765 43210',
  Location: 'Chennai, India',
  'Total experience (years)': '2.5',
  'Professional summary': 'Analyst who likes clean data.',
}
const SALARY = { 'Current CTC (per year)': '450000', 'Expected CTC (per year)': '600000', 'Notice period (days)': '30' }
const LINKS = { 'LinkedIn profile': 'https://www.linkedin.com/in/ada' }
const PRIVATE_VALUES = ['+91 98765 43210', 'Chennai, India', '450000', 'Analyst who likes clean data.', 'IIT Madras', 'Globex', 'Data Analyst']

const field = (label) => screen.getByLabelText(labelText(label))
const type = (label, value) => fireEvent.change(field(label), { target: { value } })
const click = (name) => fireEvent.click(screen.getByRole('button', { name }))

function fill(values) {
  for (const [label, value] of Object.entries(values)) type(label, value)
}

async function goTo(router, path, ready) {
  await act(() => router.navigate(path))
  await ready()
}

async function fillEverything(router) {
  await screen.findByRole('heading', { name: 'Personal information' })
  fill(PERSONAL)
  click('Save personal information')
  await screen.findByText('Personal information saved.')
  fill(SALARY)
  click('Save salary and notice period')
  await screen.findByText('Salary and notice period saved.')
  fill(LINKS)
  click('Save links')
  await screen.findByText('Links saved.')

  await goTo(router, '/profile/education', () => screen.findByRole('button', { name: 'Add education' }))
  click('Add education')
  fill({ Degree: 'B.Tech', Institution: 'IIT Madras', 'Graduation year': '2022' })
  click('Save')
  await screen.findByText('Education entry added.')

  await goTo(router, '/profile/experience', () => screen.findByRole('button', { name: 'Add experience' }))
  click('Add experience')
  fill({ Company: 'Globex', Designation: 'Analyst', 'Start date': '2022-07-01' })
  fireEvent.click(field('I currently work here'))
  click('Save')
  await screen.findByText('Work experience entry added.')

  await goTo(router, '/profile/skills', () => screen.findByRole('button', { name: 'Add skill' }))
  click('Add skill')
  fill({ Skill: 'SQL' })
  click('Save')
  await screen.findByText('Skill added.')

  await goTo(router, '/profile/preferences', () => screen.findByRole('heading', { name: 'Job preferences' }))
  fireEvent.change(screen.getByLabelText('Preferred roles'), { target: { value: 'Data Analyst' } })
  fireEvent.keyDown(screen.getByLabelText('Preferred roles'), { key: 'Enter' })
  click('Save job preferences')
  await screen.findByText('Job preferences saved.')
}

async function expectEverythingShown(router) {
  await goTo(router, '/profile', () => screen.findByRole('heading', { name: 'Personal information' }))
  for (const [label, value] of Object.entries({ ...PERSONAL, ...SALARY, ...LINKS })) {
    expect(field(label).value, label).toBe(value)
  }
  await goTo(router, '/profile/education', () => screen.findByText('B.Tech'))
  expect(screen.getByText('IIT Madras · 2022')).toBeTruthy()
  await goTo(router, '/profile/experience', () => screen.findByText('Analyst'))
  await goTo(router, '/profile/skills', () => screen.findByText('SQL'))
  await goTo(router, '/profile/preferences', () => screen.findByRole('heading', { name: 'Job preferences' }))
  expect(within(screen.getByRole('list', { name: 'Preferred roles added' })).getByText('Data Analyst')).toBeTruthy()
}

async function signInThroughForm() {
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'someone@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Str0ng-passw0rd' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

let consoleSpies
beforeEach(() => {
  consoleSpies = ['log', 'info', 'warn', 'error', 'debug'].map((method) => vi.spyOn(console, method))
})
afterEach(() => {
  // No profile value may ever be written to the console (SEC-8).
  for (const spy of consoleSpies) {
    const printed = spy.mock.calls.map((args) => args.map(String).join(' ')).join('\n')
    for (const value of PRIVATE_VALUES) expect(printed.includes(value), value).toBe(false)
  }
})

describe('profile journey', () => {
  it('keeps every section after a refresh and after signing in again; a second user sees none of it', async () => {
    const store = createProfileStore()
    const { requests } = installProfileApi({ store })

    // J-1: fill in everything, then "refresh" (a new app on the same saved session).
    let view = renderApp('/profile', { session: fakeSession() })
    await fillEverything(view.router)
    cleanup()
    view = renderApp('/profile', { session: fakeSession() })
    await expectEverythingShown(view.router)

    // J-2: sign out, sign in again (back on the page they were on, as since Phase 4):
    // same data, and 14 of 15 items complete.
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await screen.findByText("You've signed out.")
    expect(currentUrl(view.router)).toBe('/login?next=%2Fprofile%2Fpreferences')
    await signInThroughForm()
    expect(await screen.findByRole('heading', { name: 'Job preferences' })).toBeTruthy()
    await goTo(view.router, '/dashboard', () => screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' }))
    const completion = screen.getByRole('heading', { name: 'Profile completion' }).closest('section')
    expect(await within(completion).findByText('93%')).toBeTruthy()
    expect(within(completion).getByText('14 of 15 complete')).toBeTruthy()
    expect(within(completion).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      "An uploaded resume (resume upload isn't available yet)",
    ])
    await expectEverythingShown(view.router)

    // J-3: a different user signs in on the same browser and sees only their own (empty) profile.
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await screen.findByText("You've signed out.")
    supabase.auth.signInWithPassword.mockImplementationOnce(async () => {
      const session = fakeSession({ access_token: 'token-b', user: { ...USER_B } })
      supabase.auth.emit('SIGNED_IN', session)
      return { data: { session, user: session.user }, error: null }
    })
    await signInThroughForm()
    // Back on the page the first user left, now showing only the second user's (empty) preferences.
    expect(await screen.findByRole('heading', { name: 'Job preferences' })).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Preferred roles added' })).toBeNull()
    await goTo(view.router, '/dashboard', () => screen.findByRole('heading', { name: 'Welcome' }))
    await goTo(view.router, '/profile', () => screen.findByRole('heading', { name: 'Personal information' }))
    expect(field('Full name').value).toBe('')
    expect(field('Contact email').value).toBe(USER_B.email)
    await goTo(view.router, '/profile/education', () => screen.findByText('No education added yet.'))
    await goTo(view.router, '/profile/experience', () => screen.findByText('No work experience added yet.'))
    await goTo(view.router, '/profile/skills', () => screen.findByText('No skills added yet.'))
    for (const value of PRIVATE_VALUES) expect(document.body.textContent.includes(value), value).toBe(false)

    // J-4: the second user can't change the first user's record by id (the API answers 404).
    const educationOfA = store.forUser(TEST_USER).education[0]
    await expect(updateRecord('education', educationOfA.id, { degree: 'Changed' })).rejects.toMatchObject({
      response: { status: 404 },
    })
    expect(store.forUser(TEST_USER).education[0].degree).toBe('B.Tech')

    // SEC-3: every request went to the API with the token of whoever was signed in.
    expect(requests.length).toBeGreaterThan(20)
    expect(requests.every((request) => /^Bearer (test-access-token|token-b)$/.test(request.authorization))).toBe(true)
    expect(requests.every((request) => /^(GET|PUT|POST|DELETE) \/api\//.test(request.key))).toBe(true)
    expect(requests.some((request) => request.authorization === 'Bearer token-b')).toBe(true)

    // SEC-4: every body held only the fields of its form; never a user or record id.
    const allowed = {
      'PUT /api/profile/me': [...FORM_FIELDS.personal, ...FORM_FIELDS.salary, ...FORM_FIELDS.links],
      'PUT /api/profile/preferences': FORM_FIELDS.preferences,
      'POST /api/education': FORM_FIELDS.education,
      'POST /api/experience': FORM_FIELDS.experience,
      'POST /api/skills': FORM_FIELDS.skills,
      'PUT /api/education': FORM_FIELDS.education,
      'PUT /api/experience': FORM_FIELDS.experience,
      'PUT /api/skills': FORM_FIELDS.skills,
    }
    const withBodies = requests.filter((request) => request.data)
    expect(withBodies.length).toBeGreaterThanOrEqual(7)
    for (const request of withBodies) {
      const route = request.key.replace(/\/[0-9a-f-]{36}$/, '')
      const keys = Object.keys(bodyOf(request))
      expect(keys.every((key) => (allowed[route] ?? []).includes(key)), `${request.key}: ${keys}`).toBe(true)
      expect(keys.some((key) => key === 'id' || key.endsWith('_id') || key.endsWith('_at'))).toBe(false)
    }
    expect(requestsTo(requests, 'PUT /api/profile/me').length).toBe(3)

    // SEC-5: nothing from the profile is kept in browser storage.
    const stored = [localStorage, sessionStorage]
      .flatMap((storage) => Object.keys(storage).map((key) => `${key}=${storage.getItem(key)}`))
      .join('\n')
    for (const value of PRIVATE_VALUES) expect(stored.includes(value), value).toBe(false)
  }, 30000)

  it('sends a signed-out visitor to sign in, without calling the API (SEC-7)', async () => {
    const { requests } = installProfileApi()
    const { router } = renderApp('/profile/skills')
    await screen.findByRole('heading', { name: 'Sign in' })
    expect(currentUrl(router)).toBe('/login?next=%2Fprofile%2Fskills')
    await waitFor(() => expect(requests).toEqual([]))
  })
})
