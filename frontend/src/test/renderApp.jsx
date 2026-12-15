import { render } from '@testing-library/react'
import { StrictMode } from 'react'
import { RouterProvider, createMemoryRouter } from 'react-router'
import AuthProvider from '../context/AuthProvider'
import { routes } from '../routes'
import { supabase } from '../services/supabaseClient'

/**
 * Renders the real app routes at `entry` (a path or { pathname, search, state })
 * with the fake Supabase client, in StrictMode like main.jsx (so effects run
 * twice, as in development). `session` is the session "found in storage".
 */
export function renderApp(entry = '/', { session = null, holdInitialSession = false } = {}) {
  supabase.auth.setInitialSession(session, { hold: holdInitialSession })
  const router = createMemoryRouter(routes, { initialEntries: [entry] })
  const view = render(
    <StrictMode>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </StrictMode>,
  )
  return { ...view, router, auth: supabase.auth }
}

/** Current path + search of a memory router. */
export function currentUrl(router) {
  const { pathname, search } = router.state.location
  return `${pathname}${search}`
}
