import { Loader2, Send } from 'lucide-react'
import { useEffect, useState } from 'react'
import { isSafeToShowOnNeutralForm, resendConfirmation } from '../services/authService'
import { validateEmail } from '../utils/validation'
import Alert from './Alert'
import FormField from './FormField'

export const RESEND_COOLDOWN_SECONDS = 60

/**
 * Sends a new confirmation email. When `email` is not known (e.g. an expired
 * link), it asks for the address. The answer is the same whether or not the
 * address has an account.
 */
export default function ResendConfirmation({ email: knownEmail = null }) {
  const [typedEmail, setTypedEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null) // { tone, text }
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  async function handleResend(event) {
    event.preventDefault()
    const email = knownEmail ?? typedEmail
    const problem = validateEmail(email)
    if (problem) {
      setFeedback({ tone: 'error', text: problem })
      return
    }
    setBusy(true)
    setFeedback(null)
    const result = await resendConfirmation(email)
    setBusy(false)
    if (isSafeToShowOnNeutralForm(result)) {
      setFeedback({ tone: 'error', text: result.message })
      if (result.code === 'rate_limited') setCooldown(RESEND_COOLDOWN_SECONDS)
      return
    }
    setFeedback({ tone: 'success', text: 'If this address still needs confirming, a new link is on its way.' })
    setCooldown(RESEND_COOLDOWN_SECONDS)
  }

  const waiting = cooldown > 0
  return (
    <form onSubmit={handleResend} noValidate className="space-y-3">
      {!knownEmail && (
        <FormField
          id="resend-email"
          label="Email address"
          type="email"
          autoComplete="email"
          value={typedEmail}
          onChange={(event) => setTypedEmail(event.target.value)}
        />
      )}
      <button
        type="submit"
        disabled={busy || waiting}
        className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? (
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
        ) : (
          <Send aria-hidden="true" className="size-4" />
        )}
        {waiting ? `Resend available in ${cooldown}s` : 'Resend confirmation email'}
      </button>
      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
    </form>
  )
}
