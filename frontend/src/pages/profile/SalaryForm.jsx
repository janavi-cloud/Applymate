import FormField from '../../components/FormField'
import { FORM_FIELDS, moneyHint } from '../../utils/profileFormat'
import { CURRENCIES } from '../../utils/profileOptions'
import { validateSalary } from '../../utils/profileValidation'
import ProfileSectionCard from './ProfileSectionCard'

/** Salary (annual amounts in the chosen currency) and notice period. */
export default function SalaryForm({ profile, onSaved }) {
  // A saved currency that is not in the list stays available, so it is never changed by accident.
  const saved = profile?.salary_currency
  const currencies = saved && !CURRENCIES.includes(saved) ? [...CURRENCIES, saved] : CURRENCIES

  return (
    <ProfileSectionCard
      sectionId="salary"
      title="Salary and notice period"
      description="Annual amounts. Shared only when an application asks for them."
      profile={profile}
      fields={FORM_FIELDS.salary}
      validate={validateSalary}
      saveLabel="Save salary and notice period"
      savedText="Salary and notice period saved."
      onSaved={onSaved}
    >
      {(form) => {
        const currency = form.values.salary_currency
        return (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              as="select"
              label="Currency"
              required
              hint="Changing the currency doesn't convert the amounts."
              {...form.field('salary_currency')}
            >
              {currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </FormField>
            <FormField
              label="Notice period (days)"
              inputMode="numeric"
              hint="0 = can join immediately."
              {...form.field('notice_period')}
            />
            <FormField
              label="Current CTC (per year)"
              inputMode="decimal"
              hint={moneyHint(form.values.current_ctc, currency) ?? 'Annual amount, like 450000.'}
              {...form.field('current_ctc')}
            />
            <FormField
              label="Expected CTC (per year)"
              inputMode="decimal"
              hint={moneyHint(form.values.expected_ctc, currency) ?? 'Annual amount, like 600000.'}
              {...form.field('expected_ctc')}
            />
          </div>
        )
      }}
    </ProfileSectionCard>
  )
}
