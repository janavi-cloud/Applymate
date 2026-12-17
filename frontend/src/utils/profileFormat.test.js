import { describe, expect, it } from 'vitest'
import {
  FORM_FIELDS,
  changedFields,
  formValuesFrom,
  formatDateRange,
  formatLpa,
  formatMoney,
  formatMonthYear,
  localToday,
  moneyHint,
  recordPayload,
  safeHref,
  toApiValue,
  toFormValue,
} from './profileFormat'

describe('API values ↔ form values', () => {
  it('turns API values into form strings', () => {
    expect(toFormValue('full_name', null)).toBe('')
    expect(toFormValue('current_ctc', 450000)).toBe('450000')
    expect(toFormValue('total_experience', 2.5)).toBe('2.5')
    expect(toFormValue('is_current', null)).toBe(false)
    expect(toFormValue('preferred_roles', null)).toEqual([])
    expect(formValuesFrom(null, ['degree', 'cgpa'])).toEqual({ degree: '', cgpa: '' })
  })

  it('turns form values into API values', () => {
    expect(toApiValue('full_name', '  Ada  ')).toBe('Ada')
    expect(toApiValue('location', '   ')).toBe(null)
    expect(toApiValue('current_ctc', '4,50,000')).toBe(450000)
    expect(toApiValue('current_ctc', '')).toBe(null)
    expect(toApiValue('notice_period', '30')).toBe(30)
    expect(toApiValue('salary_currency', ' usd ')).toBe('USD')
    expect(toApiValue('preferred_roles', [' Analyst ', ''])).toEqual(['Analyst'])
    expect(toApiValue('is_current', 'yes')).toBe(true)
    expect(toApiValue('date_of_birth', '')).toBe(null)
  })
})

describe('changedFields (partial updates)', () => {
  const baseline = formValuesFrom({ phone: '+91 1234567', location: 'Chennai', current_ctc: 450000 }, ['phone', 'location', 'current_ctc'])

  it('returns only changed fields, ignoring spaces and number formatting', () => {
    expect(changedFields({ ...baseline, location: ' Chennai ' }, baseline, ['phone', 'location', 'current_ctc'])).toEqual({})
    expect(changedFields({ ...baseline, current_ctc: '4,50,000' }, baseline, ['current_ctc'])).toEqual({})
    expect(changedFields({ ...baseline, phone: '+91 7654321' }, baseline, ['phone', 'location'])).toEqual({
      phone: '+91 7654321',
    })
  })

  it('sends null for a cleared field and an empty list for a cleared list', () => {
    expect(changedFields({ ...baseline, location: '' }, baseline, ['location'])).toEqual({ location: null })
    expect(changedFields({ preferred_roles: [] }, { preferred_roles: ['Analyst'] }, ['preferred_roles'])).toEqual({
      preferred_roles: [],
    })
  })
})

describe('recordPayload', () => {
  const values = {
    company_name: ' Acme ',
    designation: 'Engineer',
    employment_type: '',
    start_date: '2022-01-10',
    end_date: '2023-01-01',
    is_current: true,
    description: '',
  }

  it('leaves empty optional fields out of a new record, and the end date of a current job', () => {
    expect(recordPayload('experience', values, { create: true })).toEqual({
      company_name: 'Acme',
      designation: 'Engineer',
      start_date: '2022-01-10',
      is_current: true,
    })
  })

  it('sends every field on update, with the dates together', () => {
    expect(recordPayload('experience', values, { create: false })).toEqual({
      company_name: 'Acme',
      designation: 'Engineer',
      employment_type: null,
      start_date: '2022-01-10',
      end_date: null,
      is_current: true,
      description: null,
    })
  })

  it('only ever contains the form fields', () => {
    for (const kind of ['education', 'experience', 'skills']) {
      const body = recordPayload(kind, { user_id: 'x', id: 'y', created_at: 'z' }, { create: false })
      expect(Object.keys(body).every((name) => FORM_FIELDS[kind].includes(name))).toBe(true)
    }
  })
})

describe('display', () => {
  it('formats money with Indian grouping for INR', () => {
    expect(formatMoney(450000, 'INR')).toBe('₹4,50,000')
    expect(formatMoney(450000.5, 'INR')).toBe('₹4,50,000.50')
    expect(formatMoney(450000, 'USD')).toBe('$450,000')
    expect(formatMoney(null, 'INR')).toBe(null)
  })

  it('gives an LPA hint for INR', () => {
    expect(formatLpa(450000)).toBe('4.5 LPA')
    expect(formatLpa(1234567)).toBe('12.35 LPA')
    expect(moneyHint('4,50,000', 'INR')).toBe('₹4,50,000 a year (4.5 LPA)')
    expect(moneyHint('45000', 'USD')).toBe('$45,000 a year')
    expect(moneyHint('abc', 'INR')).toBe(null)
    expect(moneyHint('', 'INR')).toBe(null)
  })

  it('formats dates as calendar dates', () => {
    const jan2022 = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' }).format(new Date(2022, 0, 1))
    expect(formatMonthYear('2022-01-01')).toBe(jan2022)
    expect(formatMonthYear('not a date')).toBe(null)
    expect(formatDateRange('2022-01-01', null, true)).toBe(`${jan2022} – Present`)
    expect(formatDateRange('2022-01-01', null, false)).toBe(`${jan2022} – End date not set`)
    expect(localToday(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('makes links only from http(s) addresses', () => {
    expect(safeHref('https://github.com/ada')).toBe('https://github.com/ada')
    expect(safeHref('javascript:alert(1)')).toBe(null)
    expect(safeHref('data:text/html,hi')).toBe(null)
    expect(safeHref(' http://example.com ')).toBe('http://example.com/')
    expect(safeHref(null)).toBe(null)
  })
})
