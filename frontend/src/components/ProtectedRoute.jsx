import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../hooks/useAuth'
import { loginPathFor } from '../utils/redirect'
import FullPageLoader from './FullPageLoader'

/** Layout route for pages that need a signed-in user. Others go to the login page and come back after. */
export default function ProtectedRoute() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <FullPageLoader label="Checking your session…" />
  if (status !== 'signedIn') return <Navigate to={loginPathFor(location)} replace />
  return <Outlet />
}
