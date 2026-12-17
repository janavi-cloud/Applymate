import { Loader2, RefreshCw } from 'lucide-react'
import Alert from './Alert'

/**
 * The loading and error states of a useApiResource result: a spinner while
 * loading, an error with "Try again" after a failure, nothing once ready.
 */
export default function ResourceStatus({ resource, failure }) {
  if (resource.status === 'loading') {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
        <Loader2 aria-hidden="true" className="size-4 animate-spin text-indigo-600" />
        Loading…
      </p>
    )
  }
  if (resource.status === 'error') {
    return (
      <div className="space-y-3">
        <Alert tone="error">
          {failure} {resource.error}
        </Alert>
        <button
          type="button"
          onClick={resource.reload}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Try again
        </button>
      </div>
    )
  }
  return null
}
