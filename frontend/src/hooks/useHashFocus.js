import { useEffect } from 'react'
import { useLocation } from 'react-router'

/**
 * Once `ready`, focuses the field named in the URL hash (e.g. /profile#phone,
 * from a profile-completion link). Only ids in `allowedIds` are used.
 */
export function useHashFocus(ready, allowedIds) {
  const { hash } = useLocation()

  useEffect(() => {
    if (!ready || !hash) return
    let id
    try {
      id = decodeURIComponent(hash.slice(1))
    } catch {
      return
    }
    if (!allowedIds.has(id)) return
    const element = document.getElementById(id)
    if (!element) return
    element.scrollIntoView?.({ block: 'center' })
    element.focus()
  }, [ready, hash, allowedIds])
}
