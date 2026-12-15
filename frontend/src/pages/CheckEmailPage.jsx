import { MailCheck } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import ResendConfirmation from '../components/ResendConfirmation'
import AuthLayout from '../layouts/AuthLayout'

/** Shown after registering. The wording is the same whether or not the address already had an account. */
export default function CheckEmailPage() {
  const location = useLocation()
  // The address comes from the register page's navigation state, never from the URL.
  const email = typeof location.state?.email === 'string' ? location.state.email : null

  return (
    <AuthLayout
      title="Check your email"
      footer={
        <Link to="/login" className="font-medium text-indigo-700 hover:text-indigo-600">
          Back to sign in
        </Link>
      }
    >
      <div className="space-y-4 text-sm text-slate-700">
        <MailCheck aria-hidden="true" className="size-8 text-indigo-600" />
        {email ? (
          <p>
            If <strong className="break-all">{email}</strong> isn&apos;t already registered, a confirmation link is
            on its way.
          </p>
        ) : (
          <p>If your address isn&apos;t already registered, a confirmation link is on its way.</p>
        )}
        <p>
          Open the link on any device to activate your account. It works once and expires after a while. If you
          can&apos;t find the email, check your spam folder.
        </p>
        <ResendConfirmation email={email} />
      </div>
    </AuthLayout>
  )
}
