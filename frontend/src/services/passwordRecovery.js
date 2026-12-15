// Marks that this tab arrived through a password-reset link, so the
// Reset Password page can be used. Kept in sessionStorage (this tab only,
// gone when it closes) and valid for 15 minutes. It holds only a timestamp.

const KEY = 'applymate.passwordRecovery'
export const RECOVERY_WINDOW_MS = 15 * 60 * 1000

export function markPasswordRecovery(now = Date.now()) {
  try {
    sessionStorage.setItem(KEY, String(now))
  } catch {
    // Storage unavailable (e.g. blocked): the reset page will explain what to do.
  }
}

export function hasPasswordRecovery(now = Date.now()) {
  try {
    const markedAt = Number(sessionStorage.getItem(KEY))
    return markedAt > 0 && now >= markedAt && now - markedAt < RECOVERY_WINDOW_MS
  } catch {
    return false
  }
}

export function clearPasswordRecovery() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Nothing to clear.
  }
}
