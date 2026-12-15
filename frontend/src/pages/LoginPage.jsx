import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import Alert from '../components/Alert'
import FormField from '../components/FormField'
import PasswordField from '../components/PasswordField'
import ResendConfirmation from '../components/ResendConfirmation'
import SubmitButton from '../components/SubmitButton'
import { useAuth } from '../hooks/useAuth'
import { useForm } from '../hooks/useForm'
import AuthLayout from '../layouts/AuthLayout'
import { AUTH_MESSAGES } from '../services/authErrors'
import { signIn } from '../services/authService'
import { validateCurrentPassword, validateEmail } from '../utils/validation'

function validate(values) {
  return { email: validateEmail(values.email), password: validateCurrentPassword(values.password) }
}

export default function LoginPage() {
  const { signOutReason } = useAuth()
  const location = useLocation()
  const form = useForm({ email: '', password: '' }, validate)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [unconfirmedEmail, setUnconfirmedEmail] = useState(null)

  const onSubmit = form.handleSubmit(async ({ email, password }) => {
    setBusy(true)
    setError(null)
    setUnconfirmedEmail(null)
    const result = await signIn({ email, password })
    form.clear(['password'])
    setBusy(false)
    // On success the route guard continues to ?next or the dashboard.
    if (result.ok) return
    if (result.code === 'email_not_confirmed') setUnconfirmedEmail(email.trim())
    else setError(result.message)
  })

  const notice = typeof location.state?.notice === 'string' ? location.state.notice : null

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Welcome back to ApplyMate AI."
      footer={
        <>
          New to ApplyMate AI?{' '}
          <Link to="/register" className="font-medium text-indigo-700 hover:text-indigo-600">
            Create an account
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {signOutReason === 'expired' && <Alert tone="info">{AUTH_MESSAGES.session_missing}</Alert>}
        {signOutReason === 'signed_out' && <Alert tone="success">You&apos;ve signed out.</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}

        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <FormField label="Email address" type="email" autoComplete="email" {...form.field('email')} />
          <PasswordField label="Password" autoComplete="current-password" {...form.field('password')} />
          <div className="text-right text-sm">
            <Link to="/forgot-password" className="font-medium text-indigo-700 hover:text-indigo-600">
              Forgot password?
            </Link>
          </div>
          <SubmitButton busy={busy} busyLabel="Signing in…">
            Sign in
          </SubmitButton>
        </form>

        {unconfirmedEmail && (
          <div className="space-y-3">
            <Alert tone="info">{AUTH_MESSAGES.email_not_confirmed}</Alert>
            <ResendConfirmation email={unconfirmedEmail} />
          </div>
        )}
      </div>
    </AuthLayout>
  )
}
