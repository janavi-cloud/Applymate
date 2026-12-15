import { describe, expect, it } from 'vitest'
import { loginPathFor, safeNextPath } from './redirect'

describe('safeNextPath', () => {
  it.each([
    ['/dashboard', '/dashboard'],
    ['/dashboard?tab=1', '/dashboard?tab=1'],
    ['/applications/42#notes', '/applications/42#notes'],
    ['/dashboard/../settings', '/settings'],
  ])('allows the in-app path %j', (next, expected) => {
    expect(safeNextPath(next)).toBe(expected)
  })

  it.each([
    null,
    undefined,
    '',
    42,
    'dashboard',
    'https://evil.example/',
    '//evil.example/',
    '//evil.example/dashboard',
    '/\\evil.example',
    '/dash\\board',
    'javascript:alert(1)',
    '/dashboard\u0000',
    '/dashboard\nLocation: x',
    '/dashboard\u007f',
    `/${'a'.repeat(512)}`,
    '/',
    '/login',
    '/login?next=/dashboard',
    '/register',
    '/forgot-password',
    '/check-email',
    '/auth/confirm?token_hash=abc&type=email',
    '/reset-password',
  ])('falls back for %j', (next) => {
    expect(safeNextPath(next)).toBe('/dashboard')
  })

  it('uses the given fallback', () => {
    expect(safeNextPath('https://evil.example', null)).toBeNull()
  })
})

describe('loginPathFor', () => {
  it('returns to the page that was asked for', () => {
    expect(loginPathFor({ pathname: '/dashboard', search: '?x=1', hash: '' })).toBe('/login?next=%2Fdashboard%3Fx%3D1')
  })

  it('does not add a next for pages that should not be returned to', () => {
    expect(loginPathFor({ pathname: '/reset-password', search: '', hash: '' })).toBe('/login')
  })
})
