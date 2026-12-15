import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeSession } from '../test/fakeSupabase'
import { api, describeApiError, onSessionRejected } from './api'
import { supabase } from './supabaseClient'

const originalAdapter = api.defaults.adapter
let requests
let unregister = () => {}

/** In-memory backend: `handler(config)` returns { status, data, headers }. */
function useBackend(handler) {
  api.defaults.adapter = async (config) => {
    requests.push({ method: config.method, url: config.url, auth: config.headers.Authorization ?? null, data: config.data })
    const reply = await handler(config)
    const response = { data: reply.data ?? {}, status: reply.status, statusText: '', headers: reply.headers ?? {}, config }
    if (config.validateStatus(response.status)) return response
    throw new AxiosError(`Request failed with status code ${reply.status}`, 'ERR_BAD_REQUEST', config, {}, response)
  }
}

const unauthorized = { status: 401, data: { detail: 'Not authenticated', code: 'not_authenticated', request_id: 'r1' } }

beforeEach(() => {
  requests = []
})

afterEach(() => {
  api.defaults.adapter = originalAdapter
  unregister()
})

describe('request token', () => {
  it('sends the signed-in user’s access token', async () => {
    supabase.auth.setInitialSession(fakeSession())
    useBackend(() => ({ status: 200, data: { ok: true } }))
    await api.get('/api/profile/me')
    expect(requests[0].auth).toBe('Bearer test-access-token')
  })

  it('sends no token when signed out', async () => {
    useBackend(() => ({ status: 200 }))
    await api.get('/health')
    expect(requests[0].auth).toBeNull()
  })
})

describe('401 from the backend', () => {
  it('refreshes the session once and retries with the new token', async () => {
    supabase.auth.setInitialSession(fakeSession())
    useBackend((config) =>
      config.headers.Authorization === 'Bearer test-refreshed-token' ? { status: 200, data: { id: 'me' } } : unauthorized,
    )
    const rejected = vi.fn()
    unregister = onSessionRejected(rejected)

    const { data } = await api.get('/api/profile/me')

    expect(data).toEqual({ id: 'me' })
    expect(supabase.auth.refreshSession).toHaveBeenCalledTimes(1)
    expect(requests.map((r) => r.auth)).toEqual(['Bearer test-access-token', 'Bearer test-refreshed-token'])
    expect(rejected).not.toHaveBeenCalled()
  })

  it('signs out (once) when the retry is refused too, and never retries twice', async () => {
    supabase.auth.setInitialSession(fakeSession())
    useBackend(() => unauthorized)
    const rejected = vi.fn()
    unregister = onSessionRejected(rejected)

    await expect(api.get('/api/profile/me')).rejects.toMatchObject({ response: { status: 401 } })

    expect(requests).toHaveLength(2)
    expect(supabase.auth.refreshSession).toHaveBeenCalledTimes(1)
    expect(rejected).toHaveBeenCalledTimes(1)
  })

  it('signs out without retrying when the refresh fails', async () => {
    supabase.auth.setInitialSession(fakeSession())
    supabase.auth.refreshSession.mockResolvedValueOnce({ data: { session: null }, error: new Error('refresh refused') })
    useBackend(() => unauthorized)
    const rejected = vi.fn()
    unregister = onSessionRejected(rejected)

    await expect(api.get('/api/profile/me')).rejects.toBeInstanceOf(AxiosError)
    expect(requests).toHaveLength(1)
    expect(rejected).toHaveBeenCalledTimes(1)
  })

  it('signs out only once when several requests are refused at the same time', async () => {
    supabase.auth.setInitialSession(fakeSession())
    useBackend(() => unauthorized)
    let finish
    const rejected = vi.fn(() => new Promise((resolve) => (finish = resolve)))
    unregister = onSessionRejected(rejected)

    const both = Promise.allSettled([api.get('/api/profile/me'), api.get('/api/dashboard/stats')])
    await vi.waitFor(() => expect(rejected).toHaveBeenCalled())
    finish()
    const results = await both

    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected'])
    expect(rejected).toHaveBeenCalledTimes(1)
  })

  it('signs out of this browser itself when nothing is registered', async () => {
    supabase.auth.setInitialSession(fakeSession())
    supabase.auth.refreshSession.mockResolvedValueOnce({ data: { session: null }, error: new Error('refused') })
    useBackend(() => unauthorized)

    await expect(api.get('/api/profile/me')).rejects.toBeInstanceOf(AxiosError)
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('leaves a 401 alone when no token was sent', async () => {
    useBackend(() => unauthorized)
    const rejected = vi.fn()
    unregister = onSessionRejected(rejected)

    await expect(api.get('/api/profile/me')).rejects.toBeInstanceOf(AxiosError)
    expect(supabase.auth.refreshSession).not.toHaveBeenCalled()
    expect(rejected).not.toHaveBeenCalled()
  })

  it.each([403, 404, 422, 500, 503])('does not refresh on HTTP %i', async (status) => {
    supabase.auth.setInitialSession(fakeSession())
    useBackend(() => ({ status, data: { detail: 'No' } }))
    await expect(api.get('/api/profile/me')).rejects.toBeInstanceOf(AxiosError)
    expect(supabase.auth.refreshSession).not.toHaveBeenCalled()
  })
})

describe('describeApiError', () => {
  const withResponse = (data, status = 500, headers = {}) => ({ response: { data, status, headers } })

  it('shows the backend’s message and its request id', () => {
    expect(describeApiError(withResponse({ detail: 'Profile not found', request_id: 'abc-123' }, 404))).toBe(
      'Profile not found (Reference: abc-123)',
    )
  })

  it('falls back to the X-Request-ID header', () => {
    expect(describeApiError(withResponse({ detail: 'Oops' }, 500, { 'x-request-id': 'hdr-1' }))).toBe(
      'Oops (Reference: hdr-1)',
    )
  })

  it('ignores a request id that does not look like one', () => {
    expect(describeApiError(withResponse({ detail: 'Oops', request_id: '<b>hi</b>' }))).toBe('Oops')
  })

  it('uses the status when there is no readable detail', () => {
    expect(describeApiError(withResponse({ detail: [{ msg: 'x' }] }, 422))).toBe('Request failed (HTTP 422)')
  })

  it('explains timeouts and unreachable backends', () => {
    expect(describeApiError({ code: 'ECONNABORTED' })).toBe('The backend took too long to respond')
    expect(describeApiError(new Error('Network Error'))).toBe('Cannot reach the backend at http://api.test. Is it running?')
  })
})

describe('no user_id from the browser', () => {
  it('no app source sends a user_id (the backend takes it from the token)', () => {
    const sources = import.meta.glob(['../**/*.{js,jsx}', '!../**/*.test.{js,jsx}', '!../test/**'], {
      query: '?raw',
      import: 'default',
      eager: true,
    })
    expect(Object.keys(sources).length).toBeGreaterThan(20)
    for (const [file, text] of Object.entries(sources)) {
      expect(text.includes('user_id'), file).toBe(false)
    }
  })
})
