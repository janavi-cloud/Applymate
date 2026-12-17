import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { COMPLETION_LABELS } from '../test/fakeProfileApi'
import { COMPLETION_LINKS } from '../utils/profileOptions'
import ProfileCompletion, { CompletionMeter } from './ProfileCompletion'

function renderInRouter(element) {
  return render(<MemoryRouter>{element}</MemoryRouter>)
}

const EXPECTED_LINKS = {
  'Full name': '/profile#full_name',
  'E-mail': '/profile#email',
  'Phone number': '/profile#phone',
  Location: '/profile#location',
  'Professional summary': '/profile#professional_summary',
  'Total experience': '/profile#total_experience',
  'Current CTC': '/profile#current_ctc',
  'Expected CTC': '/profile#expected_ctc',
  'Notice period': '/profile#notice_period',
  'LinkedIn profile': '/profile#linkedin_url',
  'At least one education entry': '/profile/education',
  'At least one work experience entry (or total experience 0 for freshers)': '/profile/experience',
  'At least one skill': '/profile/skills',
  'Preferred roles': '/profile/preferences',
}

describe('ProfileCompletion', () => {
  it('links every known missing item to where it is fixed; the resume item has no link', () => {
    renderInRouter(
      <ProfileCompletion completion={{ percent: 0, completed: 0, total: 15, missing: COMPLETION_LABELS }} />,
    )
    expect(COMPLETION_LINKS).toEqual(EXPECTED_LINKS)
    for (const [label, href] of Object.entries(EXPECTED_LINKS)) {
      expect(screen.getByRole('link', { name: label }).getAttribute('href')).toBe(href)
    }
    expect(screen.getAllByRole('link')).toHaveLength(14)
    expect(screen.getByText(/resume upload isn.t available yet/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: /resume/ })).toBeNull()
  })

  it('shows an unknown item as plain text', () => {
    renderInRouter(<ProfileCompletion completion={{ percent: 50, completed: 1, total: 2, missing: ['Something new'] }} />)
    expect(screen.getByText('Something new')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('says when the profile is complete', () => {
    renderInRouter(<ProfileCompletion completion={{ percent: 100, completed: 15, total: 15, missing: [] }} />)
    expect(screen.getByText('Your profile is complete.')).toBeTruthy()
  })

  it('reports the percent on the progress bar and keeps the bar within 0–100', () => {
    renderInRouter(<ProfileCompletion completion={{ percent: 140, completed: 1, total: 1, missing: [] }} />)
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100')
  })
})

describe('CompletionMeter', () => {
  const ready = (completion) => ({ status: 'ready', data: { profile_completion: completion }, reload: () => {} })

  it('shows the percent and a list of items to add', () => {
    renderInRouter(
      <CompletionMeter resource={ready({ percent: 93, completed: 14, total: 15, missing: ['An uploaded resume'] })} />,
    )
    expect(screen.getByText('93%')).toBeTruthy()
    const details = screen.getByText('1 item to add').closest('details')
    expect(within(details).getByText(/An uploaded resume/)).toBeTruthy()
  })

  it('shows loading and error states', () => {
    const { rerender } = renderInRouter(<CompletionMeter resource={{ status: 'loading' }} />)
    expect(screen.getByRole('status').textContent).toBe('Loading profile completion…')
    rerender(
      <MemoryRouter>
        <CompletionMeter resource={{ status: 'error', error: 'down', reload: () => {} }} />
      </MemoryRouter>,
    )
    expect(screen.getByText(/Couldn.t load profile completion/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})
