import { useState } from 'react'
import { useOutletContext } from 'react-router'
import Alert from '../../components/Alert'
import CheckboxGroup from '../../components/CheckboxGroup'
import FormField from '../../components/FormField'
import ResourceStatus from '../../components/ResourceStatus'
import SubmitButton from '../../components/SubmitButton'
import TagListField from '../../components/TagListField'
import { useUnsavedChanges } from '../../context/unsavedChanges'
import { useApiResource } from '../../hooks/useApiResource'
import { useForm } from '../../hooks/useForm'
import { readApiError } from '../../services/apiErrors'
import { updatePreferences } from '../../services/profileService'
import { FORM_FIELDS, changedFields, formValuesFrom, moneyHint } from '../../utils/profileFormat'
import { EMPLOYMENT_TYPES, WORK_MODES } from '../../utils/profileOptions'
import { validatePreferences } from '../../utils/profileValidation'

const FIELDS = FORM_FIELDS.preferences

function initialValues(preferences) {
  return { ...formValuesFrom(preferences, FIELDS), roles_draft: '', locations_draft: '' }
}

function PreferencesForm({ preferences, currency, onSaved }) {
  const form = useForm(initialValues(preferences), validatePreferences)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  useUnsavedChanges('preferences', form.isDirty)

  const onSubmit = form.handleSubmit(async (values) => {
    const changes = changedFields(values, form.baseline, FIELDS)
    if (Object.keys(changes).length === 0) {
      form.reset(form.baseline)
      setMessage({ tone: 'info', text: 'No changes to save.' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const saved = await updatePreferences(changes)
      form.reset(initialValues(saved))
      setMessage({ tone: 'success', text: 'Job preferences saved.' })
      onSaved?.(saved)
    } catch (error) {
      const result = readApiError(error, { fields: FIELDS })
      form.setServerErrors(result.fieldErrors)
      setMessage(result.message ? { tone: 'error', text: result.message } : null)
    } finally {
      setBusy(false)
    }
  })

  const salaryLabel = `Preferred salary (per year${currency ? `, ${currency}` : ''})`
  const salaryHint =
    moneyHint(form.values.preferred_salary, currency) ??
    'Annual amount, in the currency chosen under Salary and notice period in My profile.'

  return (
    <section
      aria-labelledby="preferences-heading"
      className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm"
    >
      <h2 id="preferences-heading" className="text-base font-semibold">
        Job preferences
      </h2>
      <p className="mt-1 text-sm text-slate-600">The jobs you are looking for.</p>
      <form onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
        <fieldset disabled={busy} className="min-w-0 space-y-5">
          <legend className="sr-only">Job preferences</legend>
          <TagListField
            id="preferred_roles"
            label="Preferred roles"
            noun="role"
            hint="Like Data Analyst or Frontend Developer."
            items={form.values.preferred_roles}
            onItemsChange={(items) => form.setValue('preferred_roles', items)}
            draft={form.values.roles_draft}
            onDraftChange={(text) => form.setValue('roles_draft', text)}
            error={form.errorFor('roles_draft') ?? form.errorFor('preferred_roles')}
            ref={form.register('roles_draft', 'preferred_roles')}
          />
          <TagListField
            id="preferred_locations"
            label="Preferred locations"
            noun="location"
            hint="Cities or regions, like Bengaluru or Remote (India)."
            items={form.values.preferred_locations}
            onItemsChange={(items) => form.setValue('preferred_locations', items)}
            draft={form.values.locations_draft}
            onDraftChange={(text) => form.setValue('locations_draft', text)}
            error={form.errorFor('locations_draft') ?? form.errorFor('preferred_locations')}
            ref={form.register('locations_draft', 'preferred_locations')}
          />
          <CheckboxGroup
            id="preferred_work_mode"
            legend="Work mode"
            options={WORK_MODES}
            value={form.values.preferred_work_mode}
            onChange={(value) => form.setValue('preferred_work_mode', value)}
            error={form.errorFor('preferred_work_mode')}
            ref={form.register('preferred_work_mode')}
          />
          <CheckboxGroup
            id="preferred_employment_type"
            legend="Employment type"
            options={EMPLOYMENT_TYPES}
            value={form.values.preferred_employment_type}
            onChange={(value) => form.setValue('preferred_employment_type', value)}
            error={form.errorFor('preferred_employment_type')}
            ref={form.register('preferred_employment_type')}
          />
          <FormField
            className="max-w-sm"
            label={salaryLabel}
            inputMode="decimal"
            hint={salaryHint}
            {...form.field('preferred_salary')}
          />
        </fieldset>
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton busy={busy} busyLabel="Saving…" fullWidth={false}>
            Save job preferences
          </SubmitButton>
          {form.isDirty && !busy && <span className="text-sm text-amber-700">Unsaved changes</span>}
        </div>
      </form>
    </section>
  )
}

/** /profile/preferences: roles, locations, work mode, employment type and preferred salary. */
export default function PreferencesPage() {
  const preferences = useApiResource('/api/profile/preferences')
  const profile = useApiResource('/api/profile/me') // for the salary currency
  const { refreshCompletion } = useOutletContext()

  if (preferences.status !== 'ready') {
    return (
      <section className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <ResourceStatus resource={preferences} failure="We couldn't load your job preferences." />
      </section>
    )
  }

  const currency = profile.status === 'ready' ? profile.data?.salary_currency : null
  return <PreferencesForm preferences={preferences.data} currency={currency} onSaved={refreshCompletion} />
}
