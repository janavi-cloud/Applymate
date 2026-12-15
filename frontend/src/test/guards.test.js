// The test environment itself: no real network, fake Supabase, test settings.
import { describe, expect, it } from 'vitest'
import { api } from '../services/api'
import { supabase } from '../services/supabaseClient'
import { NETWORK_BLOCKED } from './setup'

describe('test environment', () => {
  it('uses the fake Supabase client', () => {
    expect(typeof supabase.auth.setInitialSession).toBe('function')
  })

  it('blocks fetch', async () => {
    await expect(fetch('https://example.com')).rejects.toThrow(NETWORK_BLOCKED)
  })

  it('blocks real HTTP requests from the API client', async () => {
    await expect(api.get('/health')).rejects.toThrow(NETWORK_BLOCKED)
  })

  it('uses the test settings, not frontend/.env', () => {
    // Compared as booleans so a failure never prints a real value.
    expect(import.meta.env.VITE_SUPABASE_URL === 'https://test-project.supabase.co').toBe(true)
    expect(import.meta.env.VITE_SUPABASE_ANON_KEY === 'test-publishable-key').toBe(true)
    expect(import.meta.env.VITE_API_BASE_URL === 'http://api.test').toBe(true)
  })
})
