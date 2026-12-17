import { useOutletContext } from 'react-router'
import RecordList from '../../components/RecordList'
import EducationForm from './EducationForm'

function describeEducation(record) {
  return `${record.degree} at ${record.institution}`
}

function EducationSummary({ record }) {
  const details = [
    record.institution,
    record.graduation_year,
    record.cgpa !== null && record.cgpa !== undefined ? `Grade ${record.cgpa}` : null,
  ].filter((part) => part !== null && part !== undefined && part !== '')
  return (
    <>
      <p className="font-medium text-slate-900">
        {record.degree}
        {record.specialization ? ` in ${record.specialization}` : ''}
      </p>
      <p className="text-slate-600">{details.join(' · ')}</p>
    </>
  )
}

/** /profile/education: add, edit and delete education entries. */
export default function EducationPage() {
  const { refreshCompletion } = useOutletContext()
  return (
    <RecordList
      kind="education"
      title="Education"
      intro="Degrees, diplomas and school results, latest first."
      noun="education entry"
      addLabel="Add education"
      emptyText="No education added yet."
      Form={EducationForm}
      renderSummary={(record) => <EducationSummary record={record} />}
      describe={describeEducation}
      onChanged={refreshCompletion}
    />
  )
}
