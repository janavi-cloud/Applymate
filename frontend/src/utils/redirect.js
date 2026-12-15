// Where to send someone after they sign in. Only paths inside this app are
// allowed, so a crafted ?next= link cannot send users to another site.

export const DEFAULT_SIGNED_IN_PATH = '/dashboard'
const MAX_LENGTH = 512
const BASE = 'http://applymate.invalid'

// Sending someone back to these after sign-in would loop or make no sense.
const EXCLUDED_PATHS = new Set([
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/check-email',
  '/auth/confirm',
  '/reset-password',
])

function hasControlCharacter(text) {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

/** Returns `next` when it is a safe in-app path, otherwise `fallback`. */
export function safeNextPath(next, fallback = DEFAULT_SIGNED_IN_PATH) {
  if (typeof next !== 'string' || !next || next.length > MAX_LENGTH) return fallback
  if (!next.startsWith('/') || next.startsWith('//')) return fallback
  if (next.includes('\\') || hasControlCharacter(next)) return fallback
  let url
  try {
    url = new URL(next, BASE)
  } catch {
    return fallback
  }
  if (url.origin !== BASE || EXCLUDED_PATHS.has(url.pathname)) return fallback
  return `${url.pathname}${url.search}${url.hash}`
}

/** The login URL that returns to `location` (a React Router location) afterwards. */
export function loginPathFor(location) {
  const here = `${location.pathname}${location.search}${location.hash}`
  const next = safeNextPath(here, null)
  return next ? `/login?next=${encodeURIComponent(next)}` : '/login'
}
