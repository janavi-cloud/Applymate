import { createContext, useContext, useLayoutEffect } from 'react'

// Provided by AppLayout (useUnsavedChangesGuard). Forms report whether they
// have unsaved changes; the layout then warns before the user leaves the page.
export const UnsavedChangesContext = createContext(null)

/**
 * Reports this form's unsaved state under `key` while the form is on screen.
 * A layout effect, so the report is made in the same commit that shows the
 * change on screen (e.g. "Saved"), before the user can act on it.
 */
export function useUnsavedChanges(key, dirty) {
  const context = useContext(UnsavedChangesContext)
  useLayoutEffect(() => {
    if (!context) return undefined
    context.setDirty(key, dirty)
    return () => context.setDirty(key, false)
  }, [context, key, dirty])
}
