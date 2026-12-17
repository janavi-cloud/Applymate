// Decision D9 (with the review condition): unsaved changes are protected from
// in-app navigation (links, back/forward), from leaving the site (reload, close)
// and from signing out.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createProfileStore, installProfileApi, labelText } from './fakeProfileApi'
import { TEST_USER, fakeSession } from './fakeSupabase'
import { currentUrl, renderApp } from './renderApp'

function seededStore() {
  const store = createProfileStore()
  store.seed(TEST_USER, { profile: { full_name: 'Ada Lovelace' } })
  return store
}

async function openProfile(entry = '/profile') {
  const api = installProfileApi({ store: seededStore() })
  const view = renderApp(entry, { session: fakeSession() })
  await screen.findByRole('heading', { name: 'Personal information' })
  return { ...api, ...view }
}

const type = (label, value) => fireEvent.change(screen.getByLabelText(labelText(label)), { target: { value } })
const mainNav = () => screen.getByRole('navigation', { name: 'Main' })
const prompt = () => screen.queryByRole('alertdialog', { name: 'You have unsaved changes.' })

function beforeUnloadIsBlocked() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe('unsaved changes', () => {
  it('holds an in-app link until the user chooses to stay or leave', async () => {
    const { router } = await openProfile()
    type('Location', 'Pune')

    fireEvent.click(within(mainNav()).getByRole('link', { name: 'Dashboard' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'You have unsaved changes.' })
    const stay = within(dialog).getByRole('button', { name: 'Stay on this page' })
    expect(document.activeElement).toBe(stay)
    fireEvent.click(stay)
    await waitFor(() => expect(prompt()).toBeNull())
    expect(currentUrl(router)).toBe('/profile')
    expect(screen.getByLabelText(labelText('Location')).value).toBe('Pune')

    fireEvent.click(within(mainNav()).getByRole('link', { name: 'Dashboard' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave without saving' }))
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })).toBeTruthy()
    expect(currentUrl(router)).toBe('/dashboard')
  })

  it('holds the browser back button too', async () => {
    installProfileApi({ store: seededStore() })
    const { router } = renderApp('/dashboard', { session: fakeSession() })
    await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })
    await act(() => router.navigate('/profile'))
    await screen.findByRole('heading', { name: 'Personal information' })
    type('Location', 'Pune')

    await act(() => router.navigate(-1))
    expect(await screen.findByRole('alertdialog')).toBeTruthy()
    expect(currentUrl(router)).toBe('/profile')
    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }))
    await waitFor(() => expect(currentUrl(router)).toBe('/dashboard'))
  })

  it('asks the browser to warn before reloading or closing the tab, only while there are changes', async () => {
    await openProfile()
    expect(beforeUnloadIsBlocked()).toBe(false)
    type('Location', 'Pune')
    expect(beforeUnloadIsBlocked()).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save personal information' }))
    await screen.findByText('Personal information saved.')
    await waitFor(() => expect(beforeUnloadIsBlocked()).toBe(false))
  })

  it('asks before signing out', async () => {
    const { auth, router } = await openProfile()
    type('Location', 'Pune')

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Stay on this page' }))
    expect(auth.signOut).not.toHaveBeenCalled()
    expect(currentUrl(router)).toBe('/profile')

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave without saving' }))
    expect(await screen.findByText("You've signed out.")).toBeTruthy()
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(router.state.location.pathname).toBe('/login')
  })

  it('does not hold links within the same page (completion links to a field)', async () => {
    const { router } = await openProfile()
    type('Location', 'Pune')
    const meter = await screen.findByText(/items to add/)
    fireEvent.click(within(meter.closest('details')).getByRole('link', { name: 'Phone number' }))
    expect(prompt()).toBeNull()
    expect(currentUrl(router)).toBe('/profile')
    expect(router.state.location.hash).toBe('#phone')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(labelText('Phone number'))))
    expect(screen.getByLabelText(labelText('Location')).value).toBe('Pune')
  })

  it('lets the user leave freely when nothing is unsaved', async () => {
    const { router } = await openProfile()
    fireEvent.click(within(mainNav()).getByRole('link', { name: 'Dashboard' }))
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada Lovelace' })).toBeTruthy()
    expect(prompt()).toBeNull()
    expect(currentUrl(router)).toBe('/dashboard')
  })

  it('protects an open record form, and not after it is saved', async () => {
    installProfileApi({ store: seededStore() })
    const { router } = renderApp('/profile/skills', { session: fakeSession() })
    fireEvent.click(await screen.findByRole('button', { name: 'Add skill' }))
    type('Skill', 'Rust')
    fireEvent.click(screen.getByRole('link', { name: 'Education' }))
    expect(await screen.findByRole('alertdialog')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Stay on this page' }))

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Skill added.')
    fireEvent.click(screen.getByRole('link', { name: 'Education' }))
    expect(await screen.findByRole('button', { name: 'Add education' })).toBeTruthy()
    expect(prompt()).toBeNull()
    expect(currentUrl(router)).toBe('/profile/education')
  })
})
