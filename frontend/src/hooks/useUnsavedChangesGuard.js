import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker } from 'react-router'

/**
 * Warns before unsaved form changes are lost (decision D9):
 *  - in-app navigation (links, back/forward) is held by the router's blocker
 *    until the user chooses to stay or leave;
 *  - reloading or closing the tab shows the browser's own warning;
 *  - `guard(action)` asks first before other ways of leaving (Sign out).
 * Navigation that stays on the same page (only the #hash changes) is not held.
 *
 * Forms report their state with useUnsavedChanges. The set of forms with
 * unsaved changes is kept in a ref, so a navigation is checked against the
 * state as it is at that moment, never one render behind.
 */
export function useUnsavedChangesGuard() {
  const dirtyKeys = useRef(new Set())
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [pendingAction, setPendingAction] = useState(null)

  const setDirty = useCallback((key, dirty) => {
    const keys = dirtyKeys.current
    if (dirty) keys.add(key)
    else keys.delete(key)
    setHasUnsavedChanges(keys.size > 0)
  }, [])

  const shouldBlock = useCallback(
    ({ currentLocation, nextLocation }) =>
      dirtyKeys.current.size > 0 &&
      (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search),
    [],
  )
  const blocker = useBlocker(shouldBlock)

  useEffect(() => {
    if (!hasUnsavedChanges) return undefined
    function warn(event) {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasUnsavedChanges])

  const context = useMemo(() => ({ setDirty }), [setDirty])

  function guard(action) {
    if (dirtyKeys.current.size > 0) setPendingAction(() => action)
    else action()
  }

  let prompt = null
  if (blocker.state === 'blocked') {
    prompt = { stay: () => blocker.reset(), leave: () => blocker.proceed() }
  } else if (pendingAction) {
    prompt = {
      stay: () => setPendingAction(null),
      leave: () => {
        setPendingAction(null)
        pendingAction()
      },
    }
  }

  return { context, guard, prompt, hasUnsavedChanges }
}
