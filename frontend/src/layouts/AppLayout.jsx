import { BriefcaseBusiness, Loader2, LogOut } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import UnsavedChangesPrompt from '../components/UnsavedChangesPrompt'
import { UnsavedChangesContext } from '../context/unsavedChanges'
import { useAuth } from '../hooks/useAuth'
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard'

const NAV_LINKS = [
  { to: '/dashboard', label: 'Dashboard', end: true },
  { to: '/profile', label: 'Profile' },
]

/** Shell for signed-in pages. Phase 9 replaces it with the sidebar layout. */
export default function AppLayout() {
  const { user, signOut } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const unsaved = useUnsavedChangesGuard()

  async function handleSignOut() {
    setSigningOut(true)
    const result = await signOut()
    // On success the route guard moves to the login page; this only matters if it failed.
    if (!result.ok) setSigningOut(false)
  }

  return (
    <UnsavedChangesContext.Provider value={unsaved.context}>
      <div className="min-h-screen">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-6">
              <Link
                to="/dashboard"
                className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                <span className="flex size-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <BriefcaseBusiness aria-hidden="true" className="size-4" />
                </span>
                <span className="font-semibold tracking-tight">ApplyMate AI</span>
              </Link>
              <nav aria-label="Main">
                <ul className="flex gap-1">
                  {NAV_LINKS.map((link) => (
                    <li key={link.to}>
                      <NavLink
                        to={link.to}
                        end={link.end}
                        className={({ isActive }) =>
                          `rounded-md px-2.5 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                            isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:text-slate-900'
                          }`
                        }
                      >
                        {link.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
            <div className="flex min-w-0 items-center gap-3">
              {user?.email && (
                <span className="hidden truncate text-sm text-slate-600 sm:block" title={user.email}>
                  {user.email}
                </span>
              )}
              <button
                type="button"
                onClick={() => unsaved.guard(handleSignOut)}
                disabled={signingOut}
                className="inline-flex shrink-0 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {signingOut ? (
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                ) : (
                  <LogOut aria-hidden="true" className="size-4" />
                )}
                {signingOut ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          {unsaved.prompt && <UnsavedChangesPrompt onStay={unsaved.prompt.stay} onLeave={unsaved.prompt.leave} />}
          <Outlet />
        </main>
      </div>
    </UnsavedChangesContext.Provider>
  )
}
