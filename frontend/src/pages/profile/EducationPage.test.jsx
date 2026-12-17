import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { bodyOf, createProfileStore, installProfileApi, labelText, requestsTo } from '../../test/fakeProfileApi'
import { TEST_USER, fakeSession } from '../../test/fakeSupabase'
import { renderApp } from '../../test/renderApp'

const BTECH = { degree: 'B.Tech', institution: 'IIT Madras', specialization: 'Computer Science', graduation_year: 2024, cgpa: 8.6 }

async function openEducation(seed = []) {
  const store = createProfileStore()
  store.seed(TEST_USER, { education: seed })
  const api = installProfileApi({ store })
  const view = renderApp('/profile/education', { session: fakeSession() })
  await screen.findByRole('button', { name: 'Add education' })
  return { ...api, ...view, store }
}

const input = (label) => screen.getByLabelText(labelText(label))
const type = (label, value) => fireEvent.change(input(label), { target: { value } })
const click = (name) => fireEvent.click(screen.getByRole('button', { name }))
const section = () => screen.getByRole('region', { name: 'Education' })

describe('Education page', () => {
  it('shows an empty state with an Add button (E-1)', async () => {
    await openEducation()
    expect(screen.getByText('No education added yet.')).toBeTruthy()
  })

  it('adds an entry with only the filled fields (E-2)', async () => {
    const { requests, store } = await openEducation()
    click('Add education')
    type('Degree', 'B.Tech')
    type('Institution', ' IIT Madras ')
    click('Save')

    expect(await screen.findByText('Education entry added.')).toBeTruthy()
    const posts = requestsTo(requests, 'POST /api/education')
    expect(posts).toHaveLength(1)
    expect(bodyOf(posts[0])).toEqual({ degree: 'B.Tech', institution: 'IIT Madras' })
    expect(await within(section()).findByText('B.Tech')).toBeTruthy()
    expect(store.forUser(TEST_USER).education).toHaveLength(1)
    await waitFor(() => expect(document.activeElement.id).toBe(`education-item-${store.forUser(TEST_USER).education[0].id}`))
  })

  it('checks the fields before sending (E-3)', async () => {
    const { requests } = await openEducation()
    click('Add education')
    type('Graduation year', '1949')
    type('CGPA or percentage', '8.555')
    click('Save')
    expect(await screen.findByText('Enter the degree.')).toBeTruthy()
    expect(screen.getByText('Enter the institution.')).toBeTruthy()
    expect(screen.getByText('Enter a year between 1950 and 2100.')).toBeTruthy()
    expect(screen.getByText('Use at most two digits after the decimal point.')).toBeTruthy()
    expect(document.activeElement).toBe(input('Degree'))
    type('CGPA or percentage', '100.5')
    expect(screen.getByText('Enter a number from 0 to 100.')).toBeTruthy()
    expect(requestsTo(requests, 'POST /api/education')).toEqual([])
  })

  it('edits an entry, sending every field (E-4)', async () => {
    const { requests, store } = await openEducation([BTECH])
    const id = store.forUser(TEST_USER).education[0].id
    click('Edit B.Tech at IIT Madras')
    expect(input('Degree').value).toBe('B.Tech')
    expect(input('CGPA or percentage').value).toBe('8.6')
    type('Degree', 'B.E.')
    type('Specialization', '')
    click('Save')

    expect(await screen.findByText('Education entry updated.')).toBeTruthy()
    const puts = requestsTo(requests, `PUT /api/education/${id}`)
    expect(puts).toHaveLength(1)
    expect(bodyOf(puts[0])).toEqual({
      degree: 'B.E.',
      institution: 'IIT Madras',
      specialization: null,
      graduation_year: 2024,
      cgpa: 8.6,
    })
    expect(await within(section()).findByText('B.E.')).toBeTruthy()
  })

  it('asks before deleting; Cancel keeps the entry (E-5)', async () => {
    const { requests } = await openEducation([BTECH])
    click('Delete B.Tech at IIT Madras')
    const confirm = screen.getByRole('group', { name: 'Delete B.Tech at IIT Madras?' })
    expect(document.activeElement).toBe(within(confirm).getByRole('button', { name: 'Cancel' }))
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('group', { name: /Delete/ })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete B.Tech at IIT Madras' }))
    expect(requestsTo(requests, /^DELETE /)).toEqual([])
    expect(within(section()).getByText('B.Tech in Computer Science')).toBeTruthy()
  })

  it('deletes after confirming and moves focus to the heading (E-6)', async () => {
    const { requests, store } = await openEducation([BTECH])
    const id = store.forUser(TEST_USER).education[0].id
    click('Delete B.Tech at IIT Madras')
    fireEvent.click(within(screen.getByRole('group', { name: /Delete/ })).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Deleted B.Tech at IIT Madras.')).toBeTruthy()
    expect(requestsTo(requests, `DELETE /api/education/${id}`)).toHaveLength(1)
    expect(await screen.findByText('No education added yet.')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Education' })))
  })

  it('handles an entry that was already deleted elsewhere (E-7)', async () => {
    const { store } = await openEducation([BTECH])
    const id = store.forUser(TEST_USER).education[0].id
    store.removeRecord(TEST_USER, 'education', id) // e.g. in another tab
    click('Delete B.Tech at IIT Madras')
    fireEvent.click(within(screen.getByRole('group', { name: /Delete/ })).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('This entry no longer exists. The list has been refreshed.')).toBeTruthy()
    expect(await screen.findByText('No education added yet.')).toBeTruthy()
  })

  it('handles an edit of an entry that was deleted elsewhere', async () => {
    const { store } = await openEducation([BTECH])
    store.removeRecord(TEST_USER, 'education', store.forUser(TEST_USER).education[0].id)
    click('Edit B.Tech at IIT Madras')
    type('Degree', 'B.E.')
    click('Save')
    expect(await screen.findByText('This entry no longer exists. The list has been refreshed.')).toBeTruthy()
    expect(await screen.findByText('No education added yet.')).toBeTruthy()
  })

  it('lists entries in the server order: latest graduation first (E-8)', async () => {
    await openEducation([
      { degree: 'Class XII', institution: 'DAV School', graduation_year: 2020 },
      { degree: 'B.Tech', institution: 'IIT Madras', graduation_year: 2024 },
    ])
    const items = within(section()).getAllByRole('listitem')
    expect(items.map((item) => item.querySelector('p').textContent)).toEqual(['B.Tech', 'Class XII'])
  })

  it('asks before discarding changes in an open form', async () => {
    await openEducation([BTECH])
    click('Edit B.Tech at IIT Madras')
    type('Degree', 'B.E.')
    click('Add education')
    const prompt = screen.getByRole('group', { name: 'You have unsaved changes in the open form. Discard them?' })
    fireEvent.click(within(prompt).getByRole('button', { name: 'Keep editing' }))
    expect(input('Degree').value).toBe('B.E.')

    click('Cancel')
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(screen.queryByLabelText(labelText('Degree'))).toBeNull()
    expect(within(section()).getByText('B.Tech in Computer Science')).toBeTruthy()
  })
})
