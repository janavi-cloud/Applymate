import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { bodyOf, createProfileStore, installProfileApi, labelText, requestsTo } from '../../test/fakeProfileApi'
import { TEST_USER, fakeSession } from '../../test/fakeSupabase'
import { renderApp } from '../../test/renderApp'

async function openSkills(seed = [], overrides = {}) {
  const store = createProfileStore()
  store.seed(TEST_USER, { skills: seed })
  const api = installProfileApi({ store, overrides })
  const view = renderApp('/profile/skills', { session: fakeSession() })
  await screen.findByRole('button', { name: 'Add skill' })
  return { ...api, ...view, store }
}

const input = (label) => screen.getByLabelText(labelText(label))
const type = (label, value) => fireEvent.change(input(label), { target: { value } })
const click = (name) => fireEvent.click(screen.getByRole('button', { name }))
const section = () => screen.getByRole('region', { name: 'Technical skills' })

describe('Skills page', () => {
  it('adds a skill and shows it under its category (S-1)', async () => {
    const { requests } = await openSkills()
    expect(screen.getByText('No skills added yet.')).toBeTruthy()
    click('Add skill')
    type('Skill', 'Python')
    fireEvent.change(input('Proficiency'), { target: { value: 'advanced' } })
    type('Category', 'Programming languages')
    click('Save')
    expect(await screen.findByText('Skill added.')).toBeTruthy()
    expect(bodyOf(requestsTo(requests, 'POST /api/skills')[0])).toEqual({
      skill_name: 'Python',
      proficiency_level: 'advanced',
      category: 'Programming languages',
    })
    const heading = await within(section()).findByRole('heading', { name: 'Programming languages' })
    const group = heading.parentElement
    expect(within(group).getByText('Python')).toBeTruthy()
    expect(within(group).getByText('Advanced')).toBeTruthy()
  })

  it('catches a duplicate before sending (S-2)', async () => {
    const { requests } = await openSkills([{ skill_name: 'Python' }])
    click('Add skill')
    type('Skill', ' python ')
    click('Save')
    expect(await screen.findByText("You already have the skill 'Python'.")).toBeTruthy()
    expect(requestsTo(requests, 'POST /api/skills')).toEqual([])
  })

  it('shows the API duplicate message under the field (S-3)', async () => {
    const { requests } = await openSkills([], {
      'POST /api/skills': () => ({ status: 409, data: { detail: "You already have the skill 'SQL'", code: 'conflict' } }),
    })
    click('Add skill')
    type('Skill', 'SQL')
    click('Save')
    expect(await screen.findByText("You already have the skill 'SQL'.")).toBeTruthy()
    expect(input('Skill').getAttribute('aria-invalid')).toBe('true')
    expect(requestsTo(requests, 'POST /api/skills')).toHaveLength(1)
  })

  it('edits a skill (S-4)', async () => {
    const { requests, store } = await openSkills([{ skill_name: 'Python', proficiency_level: 'beginner', category: 'Languages' }])
    const id = store.forUser(TEST_USER).skills[0].id
    click('Edit Python')
    fireEvent.change(input('Proficiency'), { target: { value: 'expert' } })
    click('Save')
    expect(await screen.findByText('Skill updated.')).toBeTruthy()
    expect(bodyOf(requestsTo(requests, `PUT /api/skills/${id}`)[0])).toEqual({
      skill_name: 'Python',
      proficiency_level: 'expert',
      category: 'Languages',
    })
    expect(await within(section()).findByText('Expert')).toBeTruthy()
  })

  it('lets a skill keep its own name when edited', async () => {
    await openSkills([{ skill_name: 'Python' }, { skill_name: 'SQL' }])
    click('Edit Python')
    type('Skill', 'PYTHON')
    click('Save')
    expect(await screen.findByText('Skill updated.')).toBeTruthy()
  })

  it('deletes a skill after confirming (S-5)', async () => {
    const { requests, store } = await openSkills([{ skill_name: 'Python' }])
    const id = store.forUser(TEST_USER).skills[0].id
    click('Delete Python')
    fireEvent.click(within(screen.getByRole('group', { name: 'Delete Python?' })).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Deleted Python.')).toBeTruthy()
    expect(requestsTo(requests, `DELETE /api/skills/${id}`)).toHaveLength(1)
    expect(await screen.findByText('No skills added yet.')).toBeTruthy()
  })

  it('puts skills without a category under "Other", last (S-6)', async () => {
    await openSkills([{ skill_name: 'Git' }, { skill_name: 'SQL', category: 'Databases' }])
    const headings = within(section()).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    expect(headings).toEqual(['Databases', 'Other'])
  })
})
