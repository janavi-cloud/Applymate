import CheckboxField from '../../components/CheckboxField'
import FormField from '../../components/FormField'
import { RecordFormShell } from '../../components/RecordList'
import { useRecordForm } from '../../hooks/useRecordList'
import { LIMITS, EMPLOYMENT_TYPES } from '../../utils/profileOptions'
import { validateExperience } from '../../utils/profileValidation'

/**
 * Add or edit one job. Saving always sends the start date, end date and
 * "current" flag together, so the API checks the dates as one set.
 */
export default function ExperienceForm({ record, onSave, onCancel, onDirtyChange }) {
  const { form, busy, error, onSubmit } = useRecordForm({
    kind: 'experience',
    record,
    validate: validateExperience,
    onSave,
    onDirtyChange,
  })
  const isCurrent = form.values.is_current

  return (
    <RecordFormShell onSubmit={onSubmit} onCancel={onCancel} busy={busy} error={error}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Company" required autoComplete="organization" {...form.field('company_name')} />
        <FormField label="Designation" required autoComplete="organization-title" {...form.field('designation')} />
        <FormField as="select" label="Employment type" {...form.field('employment_type')}>
          <option value="">Not specified</option>
          {EMPLOYMENT_TYPES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FormField>
        <div className="hidden sm:block" />
        <FormField label="Start date" type="date" required {...form.field('start_date')} />
        {isCurrent ? (
          <div className="hidden sm:block" />
        ) : (
          <FormField label="End date" type="date" required min={form.values.start_date || undefined} {...form.field('end_date')} />
        )}
        <CheckboxField
          className="sm:col-span-2"
          label="I currently work here"
          hint="A current job has no end date."
          {...form.checkbox('is_current')}
        />
        <FormField
          className="sm:col-span-2"
          as="textarea"
          rows={4}
          label="Description"
          hint={`What you did and achieved. ${form.values.description.length} of ${LIMITS.longText} characters.`}
          {...form.field('description')}
        />
      </div>
    </RecordFormShell>
  )
}
