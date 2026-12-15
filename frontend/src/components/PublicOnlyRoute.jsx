import { Navigate, Outlet, useSearchParams } from 'react-router'
import { useAuth } from '../hooks/useAuth'
import { safeNextPath } from '../utils/redirect'
import FullPageLoader from './FullPageLoader'

/** Layout route for login, register and forgot password: signed-in users go on to `?next` or the dashboard. */
export default function PublicOnlyRoute() {
  const { status } = useAuth()
  const [searchParams] = useSearchParams()

  if (status === 'loading') return <FullPageLoader />
  if (status === 'signedIn') return <Navigate to={safeNextPath(searchParams.get('next'))} replace />
  return <Outlet />
}
