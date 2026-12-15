import { Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import Alert from '../components/Alert'
import ResendConfirmation from '../components/ResendConfirmation'
import AuthLayout from '../layouts/AuthLayout'
import { CONFIRM_PATH, isValidEmailLink, verifyEmailLink } from '../services/authService'
import { markPasswordRecovery } from '../services/passwordRecovery'

const linkClass = 'font-medium text-indigo-700 hover:text-indigo-600'

/**
 * Opens the links in confirmation and password-reset emails:
 * /auth/confirm?token_hash=…&type=email|signup|recovery
 * The one-time token hash is read once, removed from the address bar, and sent
 * to Supabase in a POST body. See docs/PHASE_4_PLAN.md §19.
 */
export default function AuthConfirmPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // Read once; kept only in memory so "Try again" works after a network error.
  const [link] = useState(() => ({ tokenHash: searchParams.get('token_hash'), type: searchParams.get('type') }))
  const [outcome, setOutcome] = useState(() =>
    isValidEmailLink(link.tokenHash, link.type) ? { phase: 'checking' } : { phase: 'invalid' },
  )
  const [attempt, setAttempt] = useState(0)
  const sentAttempt = useRef(-1)

  // Remove the token from the address bar and this history entry straight away.
  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState(window.history.state, '', window.location.pathname)
    }
    navigate(CONFIRM_PATH, { replace: true })
  }, [navigate])

  useEffect(() => {
    // The token works once: never send the same attempt twice (React may run effects twice in development).
    if (outcome.phase !== 'checking' || sentAttempt.current === attempt) return
    sentAttempt.current = attempt
    verifyEmailLink(link).then((result) => {
      if (!result.ok) {
        setOutcome({ phase: 'failed', code: result.code, message: result.message })
      } else if (link.type === 'recovery') {
        markPasswordRecovery()
        navigate('/reset-password', { replace: true })
      } else {
        navigate('/dashboard', { replace: true, state: { notice: 'Your email is confirmed. Welcome to ApplyMate AI!' } })
      }
    })
  }, [attempt, link, navigate, outcome.phase])

  function retry() {
    setOutcome({ phase: 'checking' })
    setAttempt((count) => count + 1)
  }

  if (outcome.phase === 'checking') {
    return (
      <AuthLayout title="Checking your link">
        <p role="status" className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 aria-hidden="true" className="size-5 animate-spin text-indigo-600" />
          One moment…
        </p>
      </AuthLayout>
    )
  }

  const isRecovery = link.type === 'recovery'

  if (outcome.phase === 'invalid') {
    return (
      <AuthLayout title="This link isn't valid">
        <div className="space-y-4 text-sm text-slate-700">
          <Alert tone="error">
            This link is incomplete. Open the most recent link from your email, or ask for a new one.
          </Alert>
          <p className="flex flex-wrap gap-x-4 gap-y-2">
            <Link to="/login" className={linkClass}>
              Sign in
            </Link>
            <Link to="/forgot-password" className={linkClass}>
              Reset your password
            </Link>
          </p>
        </div>
      </AuthLayout>
    )
  }

  if (outcome.code !== 'link_invalid') {
    // Network trouble, rate limit or an unexpected error: the link may still be good.
    return (
      <AuthLayout title="We couldn't check your link">
        <div className="space-y-4">
          <Alert tone="error">{outcome.message}</Alert>
          <button
            type="button"
            onClick={retry}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            Try again
          </button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title={isRecovery ? 'Reset link expired' : 'Confirmation link expired'}>
      <div className="space-y-4 text-sm text-slate-700">
        <Alert tone="error">{outcome.message}</Alert>
        {isRecovery ? (
          <Link to="/forgot-password" className={linkClass}>
            Request a new reset link
          </Link>
        ) : (
          <>
            <p>
              If you&apos;ve already confirmed your email,{' '}
              <Link to="/login" className={linkClass}>
                sign in
              </Link>
              . Otherwise, ask for a new confirmation link:
            </p>
            <ResendConfirmation />
          </>
        )}
      </div>
    </AuthLayout>
  )
}
