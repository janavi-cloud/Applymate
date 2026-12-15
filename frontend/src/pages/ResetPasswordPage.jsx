import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import Alert from '../components/Alert'
import FullPageLoader from '../components/FullPageLoader'
import PasswordField from '../components/PasswordField'
import SubmitButton from '../components/SubmitButton'
import { useAuth } from '../hooks/useAuth'
import { useForm } from '../hooks/useForm'
import AuthLayout from '../layouts/AuthLayout'
import { updatePassword } from '../services/authService'
import { clearPasswordRecovery, hasPasswordRecovery } from '../services/passwordRecovery'
import { PASSWORD_HINT, validateNewPassword, validatePasswordConfirmation } from '../utils/validation'

function validate(values) {
  return {
    password: validateNewPassword(values.password),
    confirmPassword: validatePasswordConfirmation(values.password, values.confirmPassword),
  }
}

/** Choose a new password. Usable only right after opening a password-reset link in this tab. */
export default function ResetPasswordPage() {
  const { status } = useAuth()
  const [fromResetLink] = useState(() => hasPasswordRecovery())

  if (status === 'loading') return <FullPageLoader />
  if (status !== 'signedIn' || !fromResetLink) {
    return (
      <AuthLayout title="Reset your password">
        <div className="space-y-4 text-sm text-slate-700">
          <p>
            To choose a new password, open the reset link from your email in this browser tab. Each link works once
            and expires after a while.
          </p>
          <Link to="/forgot-password" className="font-medium text-indigo-700 hover:text-indigo-600">
            Request a reset link
          </Link>
        </div>
      </AuthLayout>
    )
  }
  return <NewPasswordForm />
}

function NewPasswordForm() {
  const navigate = useNavigate()
  const form = useForm({ password: '', confirmPassword: '' }, validate)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setBusy(true)
    setError(null)
    const result = await updatePassword(password)
    form.clear(['password', 'confirmPassword'])
    setBusy(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    clearPasswordRecovery()
    navigate('/dashboard', { replace: true, state: { notice: 'Your password has been updated.' } })
  })

  return (
    <AuthLayout title="Choose a new password">
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <PasswordField
            label="New password"
            autoComplete="new-password"
            hint={PASSWORD_HINT}
            {...form.field('password')}
          />
          <PasswordField label="Confirm new password" autoComplete="new-password" {...form.field('confirmPassword')} />
          <SubmitButton busy={busy} busyLabel="Saving…">
            Save new password
          </SubmitButton>
        </form>
      </div>
    </AuthLayout>
  )
}
