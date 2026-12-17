import { useCallback, useEffect, useState } from 'react'
import { api, describeApiError } from '../services/api'

/**
 * Loads `GET path` from the backend: { status: 'loading' | 'ready' | 'error', data, error, reload, refresh }.
 * `reload()` shows the loading state again (after an error); `refresh()` keeps
 * the current data on screen until the new data arrives (after a save).
 */
export function useApiResource(path) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    api.get(path).then(
      ({ data }) => {
        if (!cancelled) setState({ status: 'ready', data, error: null })
      },
      (error) => {
        if (!cancelled) setState({ status: 'error', data: null, error: describeApiError(error) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [path, attempt])

  const reload = useCallback(() => {
    setState({ status: 'loading', data: null, error: null })
    setAttempt((count) => count + 1)
  }, [])

  const refresh = useCallback(() => {
    setAttempt((count) => count + 1)
  }, [])

  return { ...state, reload, refresh }
}
