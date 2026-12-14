import { BriefcaseBusiness, Loader2, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import StatusRow from '../components/StatusRow'
import { loadSystemStatus } from '../services/systemStatus'

export default function SetupStatusPage() {
  const [sections, setSections] = useState(null) // null while checks run
  const [runId, setRunId] = useState(0)

  useEffect(() => {
    let cancelled = false
    loadSystemStatus().then((result) => {
      if (!cancelled) setSections(result)
    })
    return () => {
      cancelled = true
    }
  }, [runId])

  function handleRefresh() {
    setSections(null)
    setRunId((id) => id + 1)
  }

  const allChecks = sections?.flatMap((section) => section.checks) ?? []
  const failing = allChecks.filter((check) => !check.ok).length

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <BriefcaseBusiness aria-hidden="true" className="size-5" />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">ApplyMate AI</h1>
            <p className="text-sm text-slate-600">Development setup check</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={!sections}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw aria-hidden="true" className={`size-4 ${sections ? '' : 'animate-spin'}`} />
          Run checks again
        </button>
      </header>

      <p className="mt-6 text-sm text-slate-600">
        This page confirms that the web app, the FastAPI backend and Supabase can talk to each
        other. Fix any failing check by editing the matching <code>.env</code> file, then restart
        that server.
      </p>

      {!sections ? (
        <div className="mt-8 flex items-center gap-3 text-sm text-slate-600" role="status">
          <Loader2 aria-hidden="true" className="size-5 animate-spin text-indigo-600" />
          Running checks…
        </div>
      ) : (
        <>
          <div
            role="status"
            className={`mt-8 rounded-lg border px-4 py-3 text-sm font-medium ${
              failing === 0
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            {failing === 0
              ? 'Everything is connected.'
              : `${failing} of ${allChecks.length} checks need attention.`}
          </div>

          <div className="mt-6 space-y-6">
            {sections.map((section) => (
              <section
                key={section.title}
                className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm"
              >
                <h2 className="text-base font-semibold">{section.title}</h2>
                <p className="text-sm text-slate-500">{section.description}</p>
                <ul className="mt-2 divide-y divide-slate-100">
                  {section.checks.map((check) => (
                    <StatusRow key={check.label} {...check} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </main>
  )
}
