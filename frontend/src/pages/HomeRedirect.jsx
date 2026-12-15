import { Navigate, useLocation } from 'react-router'
import FullPageLoader from '../components/FullPageLoader'
import { useAuth } from '../hooks/useAuth'
import { CONFIRM_PATH } from '../services/authService'

/** "/" until the landing page exists (Phase 9): dashboard when signed in, otherwise login. */
export default function HomeRedirect() {
  const { status } = useAuth()
  const location = useLocation()

  // Safeguard: an email link that landed on "/" still reaches the confirm page.
  if (new URLSearchParams(location.search).has('token_hash')) {
    return <Navigate to={`${CONFIRM_PATH}${location.search}`} replace />
  }
  if (status === 'loading') return <FullPageLoader />
  return <Navigate to={status === 'signedIn' ? '/dashboard' : '/login'} replace />
}
