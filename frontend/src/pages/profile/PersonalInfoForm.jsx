import FormField from '../../components/FormField'
import { FORM_FIELDS, localToday } from '../../utils/profileFormat'
import { LIMITS } from '../../utils/profileOptions'
import { validatePersonal } from '../../utils/profileValidation'
import ProfileSectionCard from './ProfileSectionCard'

/**
 * Personal information. The contact email is the profile's own value (used in
 * applications); it is separate from the sign-in email, which never changes here.
 */
export default function PersonalInfoForm({ profile, signInEmail, onSaved }) {
  return (
    <ProfileSectionCard
      sectionId="personal"
      title="Personal information"
      description="How employers see you and reach you."
      profile={profile}
      fields={FORM_FIELDS.personal}
      validate={validatePersonal}
      saveLabel="Save personal information"
      savedText="Personal information saved."
      onSaved={onSaved}
    >
      {(form) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Full name" autoComplete="name" required {...form.field('full_name')} />
          <FormField
            label="Contact email"
            type="email"
            autoComplete="email"
            hint={
              signInEmail
                ? `Used in your job applications. Your sign-in email (${signInEmail}) doesn't change here.`
                : "Used in your job applications. Your sign-in email doesn't change here."
            }
            {...form.field('email')}
          />
          <FormField
            label="Phone number"
            type="tel"
            autoComplete="tel"
            hint="With the country code, like +91 98765 43210."
            {...form.field('phone')}
          />
          <FormField label="Date of birth" type="date" max={localToday()} hint="Optional." {...form.field('date_of_birth')} />
          <FormField
            label="Location"
            autoComplete="address-level2"
            hint="City and country, like Chennai, India."
            {...form.field('location')}
          />
          <FormField
            label="Total experience (years)"
            inputMode="decimal"
            hint="Like 2.5. Enter 0 if you're a fresher."
            {...form.field('total_experience')}
          />
          <FormField
            className="sm:col-span-2"
            as="textarea"
            rows={5}
            label="Professional summary"
            hint={`A few lines about your work and strengths. ${form.values.professional_summary.length} of ${LIMITS.longText} characters.`}
            {...form.field('professional_summary')}
          />
        </div>
      )}
    </ProfileSectionCard>
  )
}
