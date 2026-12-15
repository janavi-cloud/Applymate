import { describe, expect, it } from 'vitest'
import {
  validateCurrentPassword,
  validateEmail,
  validateFullName,
  validateNewPassword,
  validatePasswordConfirmation,
} from './validation'

describe('validateFullName', () => {
  it.each([
    ['', 'Enter your full name.'],
    ['   ', 'Enter your full name.'],
    [undefined, 'Enter your full name.'],
    ['A', null],
    ['Ada Lovelace', null],
    ['x'.repeat(200), null],
    [`  ${'x'.repeat(200)}  `, null],
    ['x'.repeat(201), 'Use at most 200 characters.'],
  ])('%j -> %j', (value, expected) => {
    expect(validateFullName(value)).toBe(expected)
  })
})

describe('validateEmail', () => {
  it.each([
    ['ada@example.com', null],
    ['  ada@example.com  ', null],
    ['first.last+jobs@mail.example.co.in', null],
  ])('accepts %j', (value) => {
    expect(validateEmail(value)).toBeNull()
  })

  it('asks for an address when empty', () => {
    expect(validateEmail('  ')).toBe('Enter your email address.')
  })

  it.each(['ada', 'ada@', '@example.com', 'ada@example', 'ada lovelace@example.com', 'ada@exa mple.com'])(
    'rejects %j',
    (value) => {
      expect(validateEmail(value)).toMatch(/valid email address/)
    },
  )

  it('rejects addresses longer than 254 characters', () => {
    const local = 'a'.repeat(64)
    const domain = `${'b'.repeat(185)}.com`
    expect(validateEmail(`${local}@${domain}`)).toBeNull() // 254 characters
    expect(validateEmail(`${local}a@${domain}`)).toMatch(/valid email address/) // 255
  })
})

describe('validateNewPassword', () => {
  it.each([
    ['', 'Enter a password.'],
    ['abc1234', 'Use at least 8 characters.'],
    ['abcdefgh', 'Include at least one letter and one number.'],
    ['12345678', 'Include at least one letter and one number.'],
    ['!!!!!!!!', 'Include at least one letter and one number.'],
    ['abcdefg1', null],
    ['Correct horse 9', null],
    [`a1${'x'.repeat(70)}`, null], // 72 characters
    [`a1${'x'.repeat(71)}`, 'Use a shorter password (at most 72 characters).'],
  ])('%j -> %j', (value, expected) => {
    expect(validateNewPassword(value)).toBe(expected)
  })

  it('counts bytes like Supabase does for the 72 limit', () => {
    // 36 two-byte characters = 72 bytes (allowed); one more is too long.
    expect(validateNewPassword(`a1${'é'.repeat(35)}`)).toBeNull()
    expect(validateNewPassword(`a1${'é'.repeat(36)}`)).toMatch(/shorter password/)
  })

  it('never trims passwords', () => {
    // Spaces count as characters: 6 visible + 2 spaces = 8.
    expect(validateNewPassword(' abcde1 ')).toBeNull()
    expect(validateNewPassword('   a1   ')).toBeNull()
  })
})

describe('validatePasswordConfirmation', () => {
  it('needs the password again', () => {
    expect(validatePasswordConfirmation('abcdefg1', '')).toBe('Enter the password again.')
  })

  it('needs an exact match', () => {
    expect(validatePasswordConfirmation('abcdefg1', 'abcdefg2')).toBe('The passwords do not match.')
    expect(validatePasswordConfirmation('abcdefg1', 'abcdefg1 ')).toBe('The passwords do not match.')
    expect(validatePasswordConfirmation('abcdefg1', 'abcdefg1')).toBeNull()
  })
})

describe('validateCurrentPassword', () => {
  it('only requires something, so existing passwords are never rejected by the form', () => {
    expect(validateCurrentPassword('')).toBe('Enter your password.')
    expect(validateCurrentPassword('short')).toBeNull()
  })
})
