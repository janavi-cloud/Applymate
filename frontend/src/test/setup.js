// Runs before every test file (vite.config.js -> test.setupFiles).
import { cleanup, configure } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

// findBy*/waitFor give up after 5 s instead of 1 s: the whole suite runs files
// in parallel, and a busy machine can be slower than that. Real failures still fail.
configure({ asyncUtilTimeout: 5000 })

// Every test uses the fake Supabase client; nothing can reach a real project.
vi.mock('../services/supabaseClient', async () => {
  const { createFakeSupabaseModule } = await import('./fakeSupabase')
  return createFakeSupabaseModule()
})

// Block real network access. Axios in a simulated browser uses XMLHttpRequest;
// API tests give the client an in-memory adapter instead.
export const NETWORK_BLOCKED = 'Network access is blocked in tests'
class BlockedConnection {
  constructor() {
    throw new Error(NETWORK_BLOCKED)
  }
}
globalThis.fetch = async () => {
  throw new Error(NETWORK_BLOCKED)
}
globalThis.XMLHttpRequest = BlockedConnection
globalThis.WebSocket = BlockedConnection
globalThis.EventSource = BlockedConnection

beforeEach(async () => {
  const supabaseModule = await import('../services/supabaseClient')
  supabaseModule.resetFakeAuth?.()
  localStorage.clear()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})

afterEach(async () => {
  cleanup()
  const { uninstallFakeBackend } = await import('./fakeBackend')
  uninstallFakeBackend()
})
