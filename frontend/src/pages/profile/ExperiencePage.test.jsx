import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { formatDateRange } from '../../utils/profileFormat'
import { bodyOf, createProfileStore, installProfileApi, labelText, requestsTo } from '../../test/fakeProfileApi'
import { TEST_USER, fakeSession } from '../../test/fakeSupabase'
import { renderApp } from '../../test/renderApp'

const PAST_JOB = {
  company_name: 'Acme',
  designation: 'Analyst',
  employment_type: 'full_time',
  start_date: '2021-02-01',
  end_date: '2022-06-30',
  is_current: false,
  description: 'Built reports.',
}

async function openExperience(seed = [], overrides = {}) {
  const store = createProfileStore()
  store.seed(TEST_USER, { experience: seed })
  const api = installProfileApi({ store, overrides })
  const view = renderApp('/profile/experience', { session: fakeSession() })
  await screen.findByRole('button', { name: 'Add experience' })
  return { ...api, ...view, store }
}

const input = (label) => screen.getByLabelText(labelText(label))
const type = (label, value) => fireEvent.change(input(label), { target: { value } })
const click = (name) => fireEvent.click(screen.getByRole('button', { name }))

function fillNewJob() {
  click('Add experience')
  type('Company', 'Globex')
  type('Designation', 'Engineer')
  type('Start date', '2023-01-09')
}

describe('Experience page', () => {
  it('adds a current job without an end date (X-1)', async () => {
    const { requests } = await openExperience()
    fillNewJob()
    fireEvent.click(input('I currently work here'))
    expect(screen.queryByLabelText(labelText('End date'))).toBeNull()
    click('Save')
    expect(await screen.findByText('Work experience entry added.')).toBeTruthy()
    expect(bodyOf(requestsTo(requests, 'POST /api/experience')[0])).toEqual({
      company_name: 'Globex',
      designation: 'Engineer',
      start_date: '2023-01-09',
      is_current: true,
    })
    expect(await screen.findByText(`Globex · ${formatDateRange('2023-01-09', null, true)}`)).toBeTruthy()
  })

  it('refuses an end date before the start date (X-2)', async () => {
    const { requests } = await openExperience()
    fillNewJob()
    type('End date', '2022-12-31')
    click('Save')
    expect(await screen.findByText("The end date can't be before the start date.")).toBeTruthy()
    expect(requestsTo(requests, 'POST /api/experience')).toEqual([])
  })

  it('needs an end date for a past job (X-3, D7)', async () => {
    await openExperience()
    fillNewJob()
    click('Save')
    expect(await screen.findByText('Enter the end date, or tick "I currently work here".')).toBeTruthy()
  })

  it('sends the dates together when only the start date changes (X-4)', async () => {
    const { requests, store } = await openExperience([PAST_JOB])
    const id = store.forUser(TEST_USER).experience[0].id
    click('Edit Analyst at Acme')
    type('Start date', '2021-03-01')
    click('Save')
    expect(await screen.findByText('Work experience entry updated.')).toBeTruthy()
    expect(bodyOf(requestsTo(requests, `PUT /api/experience/${id}`)[0])).toEqual({
      company_name: 'Acme',
      designation: 'Analyst',
      employment_type: 'full_time',
      start_date: '2021-03-01',
      end_date: '2022-06-30',
      is_current: false,
      description: 'Built reports.',
    })
  })

  it('marks a past job as current by clearing its end date (X-5)', async () => {
    const { requests, store } = await openExperience([PAST_JOB])
    const id = store.forUser(TEST_USER).experience[0].id
    click('Edit Analyst at Acme')
    fireEvent.click(input('I currently work here'))
    expect(screen.queryByLabelText(labelText('End date'))).toBeNull()
    click('Save')
    await screen.findByText('Work experience entry updated.')
    const body = bodyOf(requestsTo(requests, `PUT /api/experience/${id}`)[0])
    expect(body.is_current).toBe(true)
    expect(body.end_date).toBe(null)
    expect(store.forUser(TEST_USER).experience[0].end_date).toBe(null)
  })

  it('shows a cross-field API error above the form in plain words (X-6)', async () => {
    await openExperience([], {
      'POST /api/experience': () => ({
        status: 422,
        data: { detail: [{ type: 'value_error', loc: ['body'], msg: 'Value error, end_date cannot be before start_date' }], request_id: 'req-7' },
      }),
    })
    fillNewJob()
    type('End date', '2023-02-01')
    click('Save')
    expect((await screen.findByRole('alert')).textContent).toBe(
      "The end date can't be before the start date. (Reference: req-7)",
    )
    expect(input('Company').value).toBe('Globex')
  })

  it('explains a database rule error and keeps the values (X-7)', async () => {
    await openExperience([], {
      'POST /api/experience': () => ({ status: 422, data: { detail: 'A value breaks a data rule', code: 'constraint_violation' } }),
    })
    fillNewJob()
    type('End date', '2023-02-01')
    click('Save')
    expect((await screen.findByRole('alert')).textContent).toBe(
      'A value breaks a data rule. Check the dates and numbers and try again.',
    )
    expect(input('Designation').value).toBe('Engineer')
  })

  it('tells freshers how to complete this item (X-8)', async () => {
    await openExperience()
    expect(screen.getByText('No work experience added yet.')).toBeTruthy()
    const section = screen.getByRole('region', { name: 'Work experience' })
    const link = within(section).getByRole('link', { name: 'Total experience' })
    expect(link.getAttribute('href')).toBe('/profile#total_experience')
  })

  it('shows each job with its type, dates and description', async () => {
    await openExperience([PAST_JOB])
    const section = screen.getByRole('region', { name: 'Work experience' })
    expect(within(section).getByText('Analyst')).toBeTruthy()
    expect(within(section).getByText(`Acme · Full-time · ${formatDateRange('2021-02-01', '2022-06-30', false)}`)).toBeTruthy()
    expect(within(section).getByText('Built reports.')).toBeTruthy()
  })
})
