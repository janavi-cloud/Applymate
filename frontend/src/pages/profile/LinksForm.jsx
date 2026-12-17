import { ExternalLink } from 'lucide-react'
import FormField from '../../components/FormField'
import { FORM_FIELDS, safeHref } from '../../utils/profileFormat'
import { validateLinks } from '../../utils/profileValidation'
import ProfileSectionCard from './ProfileSectionCard'

const LINKS = [
  { name: 'linkedin_url', label: 'LinkedIn profile', placeholder: 'https://www.linkedin.com/in/your-name' },
  { name: 'github_url', label: 'GitHub profile', placeholder: 'https://github.com/your-name' },
  { name: 'portfolio_url', label: 'Portfolio or website', placeholder: 'https://your-site.example' },
]

/** Social and professional links. */
export default function LinksForm({ profile, onSaved }) {
  return (
    <ProfileSectionCard
      sectionId="links"
      title="Social and professional links"
      description="Full addresses, starting with https://"
      profile={profile}
      fields={FORM_FIELDS.links}
      validate={validateLinks}
      saveLabel="Save links"
      savedText="Links saved."
      onSaved={onSaved}
    >
      {(form) => (
        <div className="grid gap-4">
          {LINKS.map(({ name, label, placeholder }) => {
            const href = safeHref(form.baseline[name])
            return (
              <div key={name}>
                <FormField label={label} type="url" inputMode="url" placeholder={placeholder} {...form.field(name)} />
                {href && (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-600"
                  >
                    Open saved {label.toLowerCase()}
                    <ExternalLink aria-hidden="true" className="size-3" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
              </div>
            )
          })}
        </div>
      )}
    </ProfileSectionCard>
  )
}
