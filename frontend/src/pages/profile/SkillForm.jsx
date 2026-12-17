import FormField from '../../components/FormField'
import { RecordFormShell } from '../../components/RecordList'
import { useRecordForm } from '../../hooks/useRecordList'
import { PROFICIENCY_LEVELS, SKILL_CATEGORY_SUGGESTIONS } from '../../utils/profileOptions'
import { validateSkill } from '../../utils/profileValidation'

/**
 * Add or edit one skill. A duplicate name (ignoring case and spaces) is caught
 * here first; the API refuses it too (409), and that message shows the same way.
 */
export default function SkillForm({ record, records, onSave, onCancel, onDirtyChange }) {
  const { form, busy, error, onSubmit } = useRecordForm({
    kind: 'skills',
    record,
    validate: (values) => validateSkill(values, records, record?.id ?? null),
    onSave,
    onDirtyChange,
  })

  return (
    <RecordFormShell onSubmit={onSubmit} onCancel={onCancel} busy={busy} error={error}>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Skill" required hint="Like Python or SQL." {...form.field('skill_name')} />
        <FormField as="select" label="Proficiency" {...form.field('proficiency_level')}>
          <option value="">Not specified</option>
          {PROFICIENCY_LEVELS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FormField>
        <FormField label="Category" list="skill-categories" hint="Pick a suggestion or type your own." {...form.field('category')} />
        <datalist id="skill-categories">
          {SKILL_CATEGORY_SUGGESTIONS.map((category) => (
            <option key={category} value={category} />
          ))}
        </datalist>
      </div>
    </RecordFormShell>
  )
}
