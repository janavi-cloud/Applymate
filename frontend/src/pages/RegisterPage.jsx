import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import Alert from '../components/Alert'
import FormField from '../components/FormField'
import PasswordField from '../components/PasswordField'
import SubmitButton from '../components/SubmitButton'
import { useForm } from '../hooks/useForm'
import AuthLayout from '../layouts/AuthLayout'
import { register } from '../services/authService'
import {
  NAME_MAX_LENGTH,
  PASSWORD_HINT,
  validateEmail,
  validateFullName,
  validateNewPassword,
  validatePasswordConfirmation,
} from '../utils/validation'

function validate(values) {
  return {
    fullName: validateFullName(values.fullName),
    email: validateEmail(values.email),
    password: validateNewPassword(values.password),
    confirmPassword: validatePasswordConfirmation(values.password, values.confirmPassword),
  }
}

export default function RegisterPage() {
  const navigate = useNavigate()
  const form = useForm({ fullName: '', email: '', password: '', confirmPassword: '' }, validate)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const onSubmit = form.handleSubmit(async ({ fullName, email, password }) => {
    setBusy(true)
    setError(null)
    const result = await register({ fullName, email, password })
    form.clear(['password', 'confirmPassword'])
    setBusy(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    // A session only comes back if email confirmation is off; the route guard
    // then opens the dashboard. Otherwise the user confirms by email first.
    if (!result.signedIn) navigate('/check-email', { state: { email: email.trim() } })
  })

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Save your profile once and reuse it on job applications."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-indigo-700 hover:text-indigo-600">
            Sign in
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <FormField
            label="Full name"
            autoComplete="name"
            maxLength={NAME_MAX_LENGTH}
            {...form.field('fullName')}
          />
          <FormField label="Email address" type="email" autoComplete="email" {...form.field('email')} />
          <PasswordField label="Password" autoComplete="new-password" hint={PASSWORD_HINT} {...form.field('password')} />
          <PasswordField label="Confirm password" autoComplete="new-password" {...form.field('confirmPassword')} />
          <SubmitButton busy={busy} busyLabel="Creating account…">
            Create account
          </SubmitButton>
        </form>
      </div>
    </AuthLayout>
  )
}
