// The real supabaseClient module (every other test uses the fake one from setup.js).
import { describe, expect, it, vi } from 'vitest'

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => ({ auth: {} })) }))

describe('supabaseClient', () => {
  it('creates the client from the environment with explicit session options', async () => {
    // Imported inside the test: restoreMocks clears recorded calls before each test.
    const { createClient } = await import('@supabase/supabase-js')
    const { AUTH_OPTIONS, isSupabaseConfigured, supabase } = await vi.importActual('./supabaseClient')

    expect(isSupabaseConfigured).toBe(true)
    expect(supabase).not.toBeNull()
    expect(createClient).toHaveBeenCalledTimes(1)
    const [url, key, options] = createClient.mock.calls[0]
    // Compared as booleans so a failure never prints a real value.
    expect(url === 'https://test-project.supabase.co').toBe(true)
    expect(key === 'test-publishable-key').toBe(true)
    expect(options).toEqual({
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
    expect(AUTH_OPTIONS.flowType).toBe('pkce')
  })
})
