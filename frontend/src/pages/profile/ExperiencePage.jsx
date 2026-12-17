import { Link, useOutletContext } from 'react-router'
import RecordList from '../../components/RecordList'
import { formatDateRange } from '../../utils/profileFormat'
import { EMPLOYMENT_TYPES, optionLabel } from '../../utils/profileOptions'
import ExperienceForm from './ExperienceForm'

function describeExperience(record) {
  return `${record.designation} at ${record.company_name}`
}

function ExperienceSummary({ record }) {
  const details = [
    record.company_name,
    record.employment_type ? optionLabel(EMPLOYMENT_TYPES, record.employment_type) : null,
    formatDateRange(record.start_date, record.end_date, record.is_current),
  ].filter(Boolean)
  return (
    <>
      <p className="font-medium text-slate-900">{record.designation}</p>
      <p className="text-slate-600">{details.join(' · ')}</p>
      {record.description && <p className="mt-1 line-clamp-3 whitespace-pre-line text-slate-600">{record.description}</p>}
    </>
  )
}

const FRESHER_HINT = (
  <p className="mt-2">
    If you&apos;re a fresher, set{' '}
    <Link to="/profile#total_experience" className="font-medium text-indigo-700 hover:text-indigo-600">
      Total experience
    </Link>{' '}
    to 0 in My profile; that counts as complete.
  </p>
)

/** /profile/experience: add, edit and delete jobs. */
export default function ExperiencePage() {
  const { refreshCompletion } = useOutletContext()
  return (
    <RecordList
      kind="experience"
      title="Work experience"
      intro="Your jobs and internships, newest first."
      noun="work experience entry"
      addLabel="Add experience"
      emptyText="No work experience added yet."
      emptyExtra={FRESHER_HINT}
      Form={ExperienceForm}
      renderSummary={(record) => <ExperienceSummary record={record} />}
      describe={describeExperience}
      onChanged={refreshCompletion}
    />
  )
}
