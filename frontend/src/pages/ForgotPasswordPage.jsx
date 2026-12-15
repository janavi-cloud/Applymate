import { useState } from 'react'
import { Link } from 'react-router'
import Alert from '../components/Alert'
import FormField from '../components/FormField'
import SubmitButton from '../components/SubmitButton'
import { useForm } from '../hooks/useForm'
import AuthLayout from '../layouts/AuthLayout'
import { isSafeToShowOnNeutralForm, requestPasswordReset } from '../services/authService'
import { validateEmail } from '../utils/validation'

function validate(values) {
  return { email: validateEmail(values.email) }
}

export default function ForgotPasswordPage() {
  const form = useForm({ email: '' }, validate)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [sentTo, setSentTo] = useState(null)

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setBusy(true)
    setError(null)
    const result = await requestPasswordReset(email)
    setBusy(false)
    // Same answer whether or not the address has an account.
    if (isSafeToShowOnNeutralForm(result)) setError(result.message)
    else setSentTo(email.trim())
  })

  const footer = (
    <Link to="/login" className="font-medium text-indigo-700 hover:text-indigo-600">
      Back to sign in
    </Link>
  )

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" footer={footer}>
        <div className="space-y-4 text-sm text-slate-700">
          <Alert tone="success">
            If an account exists for <strong className="break-all">{sentTo}</strong>, we&apos;ve sent a link to
            reset your password.
          </Alert>
          <p>
            The link works once and expires after a while. If you can&apos;t find the email, check your spam folder
            or try again in a few minutes.
          </p>
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="font-medium text-indigo-700 hover:text-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            Use a different email address
          </button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your email address and we'll send you a link to choose a new password."
      footer={footer}
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <FormField label="Email address" type="email" autoComplete="email" {...form.field('email')} />
          <SubmitButton busy={busy} busyLabel="Sending…">
            Send reset link
          </SubmitButton>
        </form>
      </div>
    </AuthLayout>
  )
}
