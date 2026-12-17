import { describe, expect, it } from 'vitest'
import { installFakeBackend } from '../test/fakeBackend'
import { fakeSession } from '../test/fakeSupabase'
import { supabase } from './supabaseClient'
import {
  createRecord,
  deleteRecord,
  getCompletion,
  getPreferences,
  getProfile,
  listRecords,
  recordPath,
  updatePreferences,
  updateProfile,
  updateRecord,
} from './profileService'

function signIn() {
  supabase.auth.setInitialSession(fakeSession())
}

const echo = (status) => (config) => ({ status, data: config.data ? JSON.parse(config.data) : { ok: true } })

describe('profileService', () => {
  it('calls each endpoint with the right method, path and body, with the token', async () => {
    signIn()
    const requests = installFakeBackend({
      'GET /api/profile/me': echo(200),
      'PUT /api/profile/me': echo(200),
      'GET /api/profile/preferences': echo(200),
      'PUT /api/profile/preferences': echo(200),
      'GET /api/education': () => ({ status: 200, data: [] }),
      'POST /api/education': echo(201),
      'PUT /api/education/abc': echo(200),
      'DELETE /api/education/abc': () => ({ status: 204 }),
      'GET /api/dashboard/stats': () => ({ status: 200, data: { profile_completion: { percent: 7 } } }),
    })

    await getProfile()
    expect(await updateProfile({ phone: '+91 9876543210' })).toEqual({ phone: '+91 9876543210' })
    await getPreferences()
    await updatePreferences({ preferred_roles: [] })
    expect(await listRecords('education')).toEqual([])
    await createRecord('education', { degree: 'B.Tech', institution: 'IIT' })
    await updateRecord('education', 'abc', { degree: 'M.Tech' })
    await deleteRecord('education', 'abc')
    expect(await getCompletion()).toEqual({ percent: 7 })

    expect(requests.map((request) => request.key)).toEqual([
      'GET /api/profile/me',
      'PUT /api/profile/me',
      'GET /api/profile/preferences',
      'PUT /api/profile/preferences',
      'GET /api/education',
      'POST /api/education',
      'PUT /api/education/abc',
      'DELETE /api/education/abc',
      'GET /api/dashboard/stats',
    ])
    expect(requests.every((request) => request.authorization === 'Bearer test-access-token')).toBe(true)
  })

  it('refuses fields outside each form (an allow-list), before any request', async () => {
    signIn()
    const requests = installFakeBackend()
    await expect(updateProfile({ phone: '1', owner: 'x' })).rejects.toThrow('Refusing to send unexpected fields: owner')
    await expect(updateProfile({ id: 'x' })).rejects.toThrow('unexpected fields: id')
    await expect(updatePreferences({ full_name: 'x' })).rejects.toThrow('unexpected fields: full_name')
    await expect(createRecord('skills', { skill_name: 'Go', created_at: 'now' })).rejects.toThrow('created_at')
    await expect(updateRecord('education', 'abc', { skill_name: 'Go' })).rejects.toThrow('skill_name')
    await expect(updateProfile(null)).rejects.toThrow('A request body object is required')
    expect(requests).toEqual([])
  })

  it('only knows the three record kinds and encodes ids', () => {
    expect(recordPath('skills')).toBe('/api/skills')
    expect(recordPath('skills', 'a/b?c')).toBe('/api/skills/a%2Fb%3Fc')
    expect(() => recordPath('applications')).toThrow('Unknown record kind: applications')
    expect(() => recordPath('../profile/me')).toThrow('Unknown record kind')
    expect(() => recordPath('skills', '')).toThrow('A record id is required')
  })
})
