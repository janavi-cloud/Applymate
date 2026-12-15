// frontend/.env without Supabase settings: pages explain it instead of crashing.
import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../services/supabaseClient', () => ({
  SUPABASE_URL: '',
  hasSupabaseKey: false,
  isSupabaseConfigured: false,
  supabase: null,
  checkSupabaseConnection: vi.fn(async () => ({ ok: false, detail: 'Skipped' })),
  resetFakeAuth: () => {}, // called by setup.js before each test
}))

const { render } = await import('@testing-library/react')
const { RouterProvider, createMemoryRouter } = await import('react-router')
const { default: AuthProvider } = await import('../context/AuthProvider')
const { routes } = await import('../routes')
const authService = await import('../services/authService')

function renderAt(path) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

describe('Supabase not configured', () => {
  it('the login page explains the setup instead of showing the form', async () => {
    renderAt('/login')
    expect(await screen.findByText(/Sign-in isn.t set up yet/)).toBeTruthy()
    expect(screen.queryByLabelText('Password')).toBeNull()
    expect(screen.getByRole('link', { name: 'Open the setup check' }).getAttribute('href')).toBe('/setup')
  })

  it('protected pages send visitors to that explanation', async () => {
    const router = renderAt('/dashboard')
    expect(await screen.findByText(/Sign-in isn.t set up yet/)).toBeTruthy()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('auth calls answer "not configured" without throwing', async () => {
    expect(await authService.signIn({ email: 'a@b.co', password: 'x' })).toMatchObject({
      ok: false,
      code: 'not_configured',
    })
  })
})
