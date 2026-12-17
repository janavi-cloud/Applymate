import FormField from '../../components/FormField'
import { RecordFormShell } from '../../components/RecordList'
import { useRecordForm } from '../../hooks/useRecordList'
import { validateEducation } from '../../utils/profileValidation'

/** Add or edit one education entry. */
export default function EducationForm({ record, onSave, onCancel, onDirtyChange }) {
  const { form, busy, error, onSubmit } = useRecordForm({
    kind: 'education',
    record,
    validate: validateEducation,
    onSave,
    onDirtyChange,
  })

  return (
    <RecordFormShell onSubmit={onSubmit} onCancel={onCancel} busy={busy} error={error}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Degree" required hint="Like B.Tech, MBA or Class XII." {...form.field('degree')} />
        <FormField label="Institution" required {...form.field('institution')} />
        <FormField label="Specialization" hint="Like Computer Science." {...form.field('specialization')} />
        <FormField label="Graduation year" inputMode="numeric" hint="Like 2024." {...form.field('graduation_year')} />
        <FormField
          label="CGPA or percentage"
          inputMode="decimal"
          hint="As on your marksheet, like 8.6 or 78.5."
          {...form.field('cgpa')}
        />
      </div>
    </RecordFormShell>
  )
}
