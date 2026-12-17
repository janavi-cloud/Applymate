import { useOutletContext } from 'react-router'
import ResourceStatus from '../../components/ResourceStatus'
import { useApiResource } from '../../hooks/useApiResource'
import { useAuth } from '../../hooks/useAuth'
import { useHashFocus } from '../../hooks/useHashFocus'
import { PROFILE_PAGE_FIELD_IDS } from '../../utils/profileOptions'
import LinksForm from './LinksForm'
import PersonalInfoForm from './PersonalInfoForm'
import SalaryForm from './SalaryForm'

/** /profile: personal information, salary and notice period, and links, each saved on its own. */
export default function ProfilePage() {
  const profile = useApiResource('/api/profile/me')
  const { refreshCompletion } = useOutletContext()
  const { user } = useAuth()
  const ready = profile.status === 'ready'

  useHashFocus(ready, PROFILE_PAGE_FIELD_IDS)

  if (!ready) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <ResourceStatus resource={profile} failure="We couldn't load your profile." />
      </section>
    )
  }

  return (
    <div className="space-y-6">
      <PersonalInfoForm profile={profile.data} signInEmail={user?.email} onSaved={refreshCompletion} />
      <SalaryForm profile={profile.data} onSaved={refreshCompletion} />
      <LinksForm profile={profile.data} onSaved={refreshCompletion} />
    </div>
  )
}
