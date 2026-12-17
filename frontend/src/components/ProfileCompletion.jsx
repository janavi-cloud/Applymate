import { Link } from 'react-router'
import { COMPLETION_LINKS, RESUME_COMPLETION_ITEM } from '../utils/profileOptions'

function clampPercent(percent) {
  return Math.min(Math.max(Number(percent) || 0, 0), 100)
}

function ProgressBar({ percent, className = 'h-2' }) {
  const value = clampPercent(percent)
  return (
    <div
      role="progressbar"
      aria-label="Profile completion"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className={`overflow-hidden rounded-full bg-slate-100 ${className}`}
    >
      <div className="h-full rounded-full bg-indigo-600" style={{ width: `${value}%` }} />
    </div>
  )
}

/** One missing item: a link to where it is fixed, or plain text if there is nowhere to go yet. */
function MissingItem({ label }) {
  if (label === RESUME_COMPLETION_ITEM) {
    return (
      <>
        {label} <span className="text-slate-500">(resume upload isn&apos;t available yet)</span>
      </>
    )
  }
  const to = COMPLETION_LINKS[label]
  if (!to) return label
  return (
    <Link to={to} className="font-medium text-indigo-700 underline-offset-2 hover:text-indigo-600 hover:underline">
      {label}
    </Link>
  )
}

function MissingList({ missing }) {
  return (
    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-600">
      {missing.map((item) => (
        <li key={item}>
          <MissingItem label={item} />
        </li>
      ))}
    </ul>
  )
}

/** The completion card body on the dashboard: percent, progress bar and what is still missing. */
export default function ProfileCompletion({ completion }) {
  if (!completion) return <p className="text-sm text-slate-600">No completion data yet.</p>
  const { percent, completed, total, missing } = completion
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-baseline justify-between">
        <span className="text-3xl font-semibold text-slate-900">{percent}%</span>
        <span className="text-slate-600">
          {completed} of {total} complete
        </span>
      </div>
      <ProgressBar percent={percent} />
      {missing?.length ? (
        <div>
          <p className="font-medium text-slate-800">Still to add</p>
          <MissingList missing={missing} />
        </div>
      ) : (
        <p className="text-emerald-700">Your profile is complete.</p>
      )}
    </div>
  )
}

/** A compact meter for the profile pages; refreshes quietly after each save. */
export function CompletionMeter({ resource }) {
  if (resource.status === 'loading') {
    return (
      <p role="status" className="text-sm text-slate-600">
        Loading profile completion…
      </p>
    )
  }
  if (resource.status === 'error') {
    return (
      <div className="flex items-center gap-2 text-sm text-rose-700">
        <span>Couldn&apos;t load profile completion.</span>
        <button
          type="button"
          onClick={resource.reload}
          className="rounded font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          Try again
        </button>
      </div>
    )
  }
  const completion = resource.data?.profile_completion
  if (!completion) return null
  const missing = completion.missing ?? []
  return (
    <div className="w-full max-w-xs space-y-1 text-sm sm:w-64">
      <p className="text-slate-700">
        Profile <span className="font-semibold text-slate-900">{completion.percent}%</span> complete
      </p>
      <ProgressBar percent={completion.percent} className="h-1.5" />
      {missing.length > 0 && (
        <details>
          <summary className="cursor-pointer text-slate-600 hover:text-slate-900">
            {missing.length === 1 ? '1 item to add' : `${missing.length} items to add`}
          </summary>
          <MissingList missing={missing} />
        </details>
      )}
    </div>
  )
}
