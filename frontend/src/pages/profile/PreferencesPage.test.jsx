import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { bodyOf, createProfileStore, installProfileApi, requestsTo } from '../../test/fakeProfileApi'
import { TEST_USER, fakeSession } from '../../test/fakeSupabase'
import { renderApp } from '../../test/renderApp'

async function openPreferences(seed = {}) {
  const store = createProfileStore()
  store.seed(TEST_USER, seed)
  const api = installProfileApi({ store })
  const view = renderApp('/profile/preferences', { session: fakeSession() })
  await screen.findByRole('heading', { name: 'Job preferences' })
  return { ...api, ...view, store }
}

const rolesInput = () => screen.getByLabelText('Preferred roles')
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save job preferences' }))

function addRole(text, how = 'enter') {
  fireEvent.change(rolesInput(), { target: { value: text } })
  if (how === 'enter') fireEvent.keyDown(rolesInput(), { key: 'Enter' })
  else fireEvent.click(screen.getByRole('button', { name: 'Add role' }))
}

describe('Job preferences page', () => {
  it('starts empty for a new user and creates preferences on the first save (R-1, R-2)', async () => {
    const { requests, store } = await openPreferences()
    expect(screen.getAllByText(/0 of 20 added\./)).toHaveLength(2) // roles and locations
    addRole('Data Analyst')
    expect(requestsTo(requests, 'PUT /api/profile/preferences')).toEqual([])
    addRole('BI Developer', 'button')
    save()
    expect(await screen.findByText('Job preferences saved.')).toBeTruthy()
    expect(bodyOf(requestsTo(requests, 'PUT /api/profile/preferences')[0])).toEqual({
      preferred_roles: ['Data Analyst', 'BI Developer'],
    })
    expect(store.forUser(TEST_USER).preferences.preferred_roles).toEqual(['Data Analyst', 'BI Developer'])
  })

  it('refuses a duplicate role (R-3) and a 21st role (R-4)', async () => {
    await openPreferences({
      preferences: { preferred_roles: Array.from({ length: 20 }, (_, index) => `Role ${index}`), preferred_locations: [], preferred_work_mode: [], preferred_employment_type: [] },
    })
    addRole('role 3')
    expect(screen.getByText('Already in the list.')).toBeTruthy()
    addRole('Role 21')
    expect(screen.getByText('You can add up to 20.')).toBeTruthy()
  })

  it('clears roles with an empty list (R-5)', async () => {
    const { requests } = await openPreferences({
      preferences: { preferred_roles: ['Analyst'], preferred_locations: ['Pune'], preferred_work_mode: [], preferred_employment_type: [] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Remove Analyst' }))
    save()
    await screen.findByText('Job preferences saved.')
    expect(bodyOf(requestsTo(requests, 'PUT /api/profile/preferences')[0])).toEqual({ preferred_roles: [] })
  })

  it('saves work modes, employment types and salary (R-6)', async () => {
    const { requests } = await openPreferences()
    const modes = screen.getByRole('group', { name: 'Work mode' })
    fireEvent.click(within(modes).getByLabelText('Hybrid'))
    fireEvent.click(within(modes).getByLabelText('Remote'))
    fireEvent.click(within(screen.getByRole('group', { name: 'Employment type' })).getByLabelText('Internship'))
    fireEvent.change(screen.getByLabelText('Preferred salary (per year, INR)'), { target: { value: '6,00,000' } })
    expect(screen.getByText('₹6,00,000 a year (6 LPA)')).toBeTruthy()
    save()
    await screen.findByText('Job preferences saved.')
    expect(bodyOf(requestsTo(requests, 'PUT /api/profile/preferences')[0])).toEqual({
      preferred_work_mode: ['remote', 'hybrid'],
      preferred_employment_type: ['internship'],
      preferred_salary: 600000,
    })
  })

  it('labels the salary in the profile currency (R-7)', async () => {
    await openPreferences({ profile: { salary_currency: 'USD' } })
    expect(await screen.findByLabelText('Preferred salary (per year, USD)')).toBeTruthy()
  })

  it('does not lose a role that was typed but not added', async () => {
    const { requests } = await openPreferences()
    fireEvent.change(rolesInput(), { target: { value: 'Analyst' } })
    expect(screen.getByText('Unsaved changes')).toBeTruthy()
    save()
    expect(await screen.findByText('Select Add to add this role, or clear the box.')).toBeTruthy()
    expect(document.activeElement).toBe(rolesInput())
    expect(requestsTo(requests, 'PUT /api/profile/preferences')).toEqual([])
  })
})
