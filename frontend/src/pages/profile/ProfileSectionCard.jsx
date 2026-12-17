import { useState } from 'react'
import Alert from '../../components/Alert'
import SubmitButton from '../../components/SubmitButton'
import { useUnsavedChanges } from '../../context/unsavedChanges'
import { useForm } from '../../hooks/useForm'
import { readApiError } from '../../services/apiErrors'
import { updateProfile } from '../../services/profileService'
import { changedFields, formValuesFrom } from '../../utils/profileFormat'

/**
 * One card of the My profile page with its own form and Save button. Saving
 * sends only this card's changed fields (PUT /api/profile/me is a partial
 * update), then shows the saved values returned by the API.
 */
export default function ProfileSectionCard({
  sectionId,
  title,
  description,
  profile,
  fields,
  validate,
  saveLabel,
  savedText,
  onSaved,
  children,
}) {
  const form = useForm(formValuesFrom(profile, fields), validate)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const headingId = `${sectionId}-heading`

  useUnsavedChanges(`profile-${sectionId}`, form.isDirty)

  const onSubmit = form.handleSubmit(async (values) => {
    const changes = changedFields(values, form.baseline, fields)
    if (Object.keys(changes).length === 0) {
      form.reset(form.baseline) // only spaces changed: nothing to send
      setMessage({ tone: 'info', text: 'No changes to save.' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const saved = await updateProfile(changes)
      form.reset(formValuesFrom(saved, fields))
      setMessage({ tone: 'success', text: savedText })
      onSaved?.(saved)
    } catch (error) {
      const result = readApiError(error, { fields })
      form.setServerErrors(result.fieldErrors)
      setMessage(result.message ? { tone: 'error', text: result.message } : null)
    } finally {
      setBusy(false)
    }
  })

  return (
    <section
      id={sectionId}
      aria-labelledby={headingId}
      className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm"
    >
      <h2 id={headingId} className="text-base font-semibold">
        {title}
      </h2>
      {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      <form onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
        <fieldset disabled={busy} className="min-w-0">
          <legend className="sr-only">{title}</legend>
          {children(form)}
        </fieldset>
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton busy={busy} busyLabel="Saving…" fullWidth={false}>
            {saveLabel}
          </SubmitButton>
          {form.isDirty && !busy && <span className="text-sm text-amber-700">Unsaved changes</span>}
        </div>
      </form>
    </section>
  )
}
