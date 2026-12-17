import { useMemo } from 'react'
import { NavLink, Outlet } from 'react-router'
import { CompletionMeter } from '../components/ProfileCompletion'
import { useApiResource } from '../hooks/useApiResource'
import { PROFILE_SECTIONS } from '../utils/profileOptions'

/**
 * Frame of the profile pages: heading, section navigation and the completion
 * meter. Pages call `refreshCompletion()` (outlet context) after each save.
 */
export default function ProfileLayout() {
  const stats = useApiResource('/api/dashboard/stats')
  const { refresh } = stats
  const context = useMemo(() => ({ refreshCompletion: refresh }), [refresh])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My profile</h1>
          <p className="mt-1 text-sm text-slate-600">
            ApplyMate AI uses these details to fill in job applications for you.
          </p>
        </div>
        <CompletionMeter resource={stats} />
      </div>

      <nav aria-label="Profile sections">
        <ul className="flex gap-1 overflow-x-auto border-b border-slate-200">
          {PROFILE_SECTIONS.map((section) => (
            <li key={section.to}>
              <NavLink
                to={section.to}
                end={section.end}
                className={({ isActive }) =>
                  `-mb-px block border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                    isActive
                      ? 'border-indigo-600 text-indigo-700'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`
                }
              >
                {section.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <Outlet context={context} />
    </div>
  )
}
