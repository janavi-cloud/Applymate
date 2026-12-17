import { useOutletContext } from 'react-router'
import RecordList from '../../components/RecordList'
import { PROFICIENCY_LEVELS, optionLabel } from '../../utils/profileOptions'
import SkillForm from './SkillForm'

function SkillSummary({ record }) {
  return (
    <p className="flex flex-wrap items-center gap-2">
      <span className="font-medium text-slate-900">{record.skill_name}</span>
      {record.proficiency_level && (
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
          {optionLabel(PROFICIENCY_LEVELS, record.proficiency_level)}
        </span>
      )}
    </p>
  )
}

/** /profile/skills: skills grouped by category. */
export default function SkillsPage() {
  const { refreshCompletion } = useOutletContext()
  return (
    <RecordList
      kind="skills"
      title="Technical skills"
      intro="Skills you can show in an application, grouped by category."
      noun="skill"
      addLabel="Add skill"
      emptyText="No skills added yet."
      Form={SkillForm}
      renderSummary={(record) => <SkillSummary record={record} />}
      describe={(record) => record.skill_name}
      groupBy={(record) => record.category?.trim() || null}
      conflictField="skill_name"
      onChanged={refreshCompletion}
    />
  )
}
