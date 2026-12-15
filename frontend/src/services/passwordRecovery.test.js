import { describe, expect, it, vi } from 'vitest'
import { RECOVERY_WINDOW_MS, clearPasswordRecovery, hasPasswordRecovery, markPasswordRecovery } from './passwordRecovery'

describe('password recovery flag', () => {
  it('is off by default', () => {
    expect(hasPasswordRecovery()).toBe(false)
  })

  it('is on after a reset link, for 15 minutes, in this tab only (sessionStorage)', () => {
    markPasswordRecovery(1_000_000)
    expect(hasPasswordRecovery(1_000_000)).toBe(true)
    expect(hasPasswordRecovery(1_000_000 + RECOVERY_WINDOW_MS - 1)).toBe(true)
    expect(hasPasswordRecovery(1_000_000 + RECOVERY_WINDOW_MS)).toBe(false)
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(1)
  })

  it('stores only a timestamp', () => {
    markPasswordRecovery(1_234)
    expect(sessionStorage.getItem('applymate.passwordRecovery')).toBe('1234')
  })

  it('ignores a timestamp from the future or garbage', () => {
    markPasswordRecovery(5_000)
    expect(hasPasswordRecovery(4_000)).toBe(false)
    sessionStorage.setItem('applymate.passwordRecovery', 'yes')
    expect(hasPasswordRecovery()).toBe(false)
  })

  it('can be cleared', () => {
    markPasswordRecovery()
    clearPasswordRecovery()
    expect(hasPasswordRecovery()).toBe(false)
  })

  it('fails closed when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => markPasswordRecovery()).not.toThrow()
    expect(hasPasswordRecovery()).toBe(false)
  })
})
