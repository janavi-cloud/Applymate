import { describe, expect, it } from 'vitest'
import {
  findDuplicateSkill,
  validateBirthDate,
  validateCgpa,
  validateContactEmail,
  validateCurrency,
  validateEducation,
  validateExperience,
  validateGraduationYear,
  validateListItem,
  validateMaxLength,
  validateMoney,
  validateNoticePeriod,
  validatePersonal,
  validatePhone,
  validatePreferences,
  validateRequired,
  validateSkill,
  validateUrl,
  validateYears,
} from './profileValidation'

const ok = null

describe('text length rules', () => {
  it('counts trimmed characters', () => {
    expect(validateMaxLength('x'.repeat(200), 200)).toBe(ok)
    expect(validateMaxLength(` ${'x'.repeat(200)} `, 200)).toBe(ok)
    expect(validateMaxLength('x'.repeat(201), 200)).toBe('Use at most 200 characters.')
    expect(validateMaxLength(null, 10)).toBe(ok)
  })

  it('requires non-blank text', () => {
    expect(validateRequired('   ', 200, 'Enter the degree.')).toBe('Enter the degree.')
    expect(validateRequired('B.Tech', 200, 'Enter the degree.')).toBe(ok)
    expect(validateRequired('x'.repeat(301), 300, 'Enter it.')).toBe('Use at most 300 characters.')
  })
})

describe('personal information', () => {
  it('requires the full name and allows an empty contact email', () => {
    const errors = validatePersonal({
      full_name: ' ',
      email: '',
      phone: '',
      date_of_birth: '',
      location: '',
      total_experience: '',
      professional_summary: '',
    })
    expect(errors.full_name).toBe('Enter your full name.')
    expect(Object.entries(errors).filter(([name, message]) => name !== 'full_name' && message)).toEqual([])
  })

  it('checks the contact email shape like the sign-in pages', () => {
    expect(validateContactEmail('')).toBe(ok)
    expect(validateContactEmail('ada@example.com')).toBe(ok)
    expect(validateContactEmail('ada@@example')).toBe('Enter a valid email address, like name@example.com.')
  })

  it('accepts common phone formats with 7–15 digits (D8)', () => {
    for (const phone of ['+91 98765 43210', '(044) 2345-6789', '9876543210', '1234567']) expect(validatePhone(phone)).toBe(ok)
    expect(validatePhone('123456')).toBe('Enter a phone number with 7 to 15 digits.')
    expect(validatePhone('1234567890123456')).toBe('Enter a phone number with 7 to 15 digits.')
    expect(validatePhone('call me')).toBe('Use digits, spaces and + - ( ) only, like +91 98765 43210.')
    expect(validatePhone('1-'.repeat(16))).toBe('Use digits, spaces and + - ( ) only, like +91 98765 43210.')
  })

  it('checks the date of birth range', () => {
    expect(validateBirthDate('', '2026-12-15')).toBe(ok)
    expect(validateBirthDate('1900-01-01', '2026-12-15')).toBe(ok)
    expect(validateBirthDate('2026-12-15', '2026-12-15')).toBe(ok)
    expect(validateBirthDate('1899-12-31', '2026-12-15')).toBe('Enter a date from 1 January 1900 onwards.')
    expect(validateBirthDate('2026-12-16', '2026-12-15')).toBe("The date of birth can't be in the future.")
    expect(validateBirthDate('2026-02-30', '2026-12-15')).toBe('Enter a valid date.')
  })

  it('checks total experience: 0–60 years, one decimal', () => {
    for (const years of ['0', '2.5', '60', '60.0']) expect(validateYears(years)).toBe(ok)
    expect(validateYears('60.5')).toBe('Enter a number from 0 to 60.')
    expect(validateYears('61')).toBe('Enter a number from 0 to 60.')
    expect(validateYears('2.55')).toBe('Use at most one digit after the decimal point.')
    expect(validateYears('-1')).toBe('Enter the number of years, like 2.5.')
    expect(validateYears('two')).toBe('Enter the number of years, like 2.5.')
  })
})

describe('salary and notice period', () => {
  it('accepts amounts with commas and spaces, up to 12 + 2 digits', () => {
    for (const amount of ['0', '450000', '4,50,000', '450 000', '450000.5', '450000.50', '999999999999.99']) {
      expect(validateMoney(amount)).toBe(ok)
    }
    expect(validateMoney('1000000000000')).toBe('Use at most 12 digits before the decimal point.')
    expect(validateMoney('12.345')).toBe('Use at most 2 digits after the decimal point.')
    expect(validateMoney('-5')).toBe('Enter an amount in numbers, like 450000.')
    expect(validateMoney('4.5 LPA')).toBe('Enter an amount in numbers, like 450000.')
  })

  it('checks the notice period: whole days 0–365', () => {
    expect(validateNoticePeriod('0')).toBe(ok)
    expect(validateNoticePeriod('365')).toBe(ok)
    expect(validateNoticePeriod('366')).toBe('Enter a number from 0 to 365.')
    expect(validateNoticePeriod('30.5')).toBe('Enter a whole number of days, like 30.')
  })

  it('accepts the offered currencies and a saved three-letter code', () => {
    expect(validateCurrency('INR')).toBe(ok)
    expect(validateCurrency('JPY')).toBe(ok)
    expect(validateCurrency('')).toBe('Choose a currency.')
    expect(validateCurrency('rupees')).toBe('Choose a currency.')
  })
})

describe('links', () => {
  it('requires http(s) addresses without spaces, up to 500 characters', () => {
    expect(validateUrl('')).toBe(ok)
    expect(validateUrl('https://www.linkedin.com/in/ada')).toBe(ok)
    expect(validateUrl('HTTP://example.com')).toBe(ok)
    expect(validateUrl('ftp://example.com')).toBe('Enter the full address, starting with https://')
    expect(validateUrl('javascript:alert(1)')).toBe('Enter the full address, starting with https://')
    expect(validateUrl('https://exa mple.com')).toBe('Enter the full address, starting with https://')
    expect(validateUrl(`https://${'a'.repeat(493)}`)).toBe('Use at most 500 characters.')
  })
})

describe('education', () => {
  it('requires degree and institution and checks year and grade', () => {
    const errors = validateEducation({ degree: '', institution: '', specialization: '', graduation_year: '1949', cgpa: '100.5' })
    expect(errors).toEqual({
      degree: 'Enter the degree.',
      institution: 'Enter the institution.',
      specialization: null,
      graduation_year: 'Enter a year between 1950 and 2100.',
      cgpa: 'Enter a number from 0 to 100.',
    })
    expect(validateGraduationYear('2100')).toBe(ok)
    expect(validateGraduationYear('2101')).toBe('Enter a year between 1950 and 2100.')
    expect(validateCgpa('8.555')).toBe('Use at most two digits after the decimal point.')
    expect(validateCgpa('78.5')).toBe(ok)
  })
})

describe('experience', () => {
  const job = {
    company_name: 'Acme',
    designation: 'Engineer',
    start_date: '2022-01-10',
    end_date: '2023-05-31',
    is_current: false,
    description: '',
  }

  it('accepts a past job and a current job without an end date', () => {
    expect(Object.values(validateExperience(job)).filter(Boolean)).toEqual([])
    expect(Object.values(validateExperience({ ...job, end_date: '', is_current: true })).filter(Boolean)).toEqual([])
  })

  it('needs an end date for a past job (D7) that is not before the start', () => {
    expect(validateExperience({ ...job, end_date: '' }).end_date).toBe(
      'Enter the end date, or tick "I currently work here".',
    )
    expect(validateExperience({ ...job, end_date: '2021-12-31' }).end_date).toBe(
      "The end date can't be before the start date.",
    )
    expect(validateExperience({ ...job, end_date: '2022-01-10' }).end_date).toBe(ok)
  })

  it('requires company, designation and start date', () => {
    const errors = validateExperience({ ...job, company_name: '', designation: ' ', start_date: '' })
    expect(errors.company_name).toBe('Enter the company name.')
    expect(errors.designation).toBe('Enter your designation.')
    expect(errors.start_date).toBe('Enter the start date.')
  })
})

describe('skills', () => {
  const skills = [{ id: 'a', skill_name: 'Python' }]

  it('finds duplicates ignoring case and outer spaces', () => {
    expect(findDuplicateSkill(' python ', skills)).toEqual(skills[0])
    expect(findDuplicateSkill('Python', skills, 'a')).toBe(null)
    expect(validateSkill({ skill_name: 'PYTHON', category: '' }, skills).skill_name).toBe(
      "You already have the skill 'Python'.",
    )
    expect(validateSkill({ skill_name: '', category: 'x'.repeat(51) }, skills)).toEqual({
      skill_name: 'Enter a skill.',
      category: 'Use at most 50 characters.',
    })
  })
})

describe('preferences', () => {
  it('checks new list items', () => {
    expect(validateListItem('Data Analyst', [], { noun: 'role' })).toBe(ok)
    expect(validateListItem('  ', [], { noun: 'role' })).toBe('Type a role first.')
    expect(validateListItem('data analyst', ['Data Analyst'])).toBe('Already in the list.')
    expect(validateListItem('x'.repeat(101), [])).toBe('Use at most 100 characters.')
    expect(validateListItem('One more', Array.from({ length: 20 }, (_, i) => `Role ${i}`))).toBe('You can add up to 20.')
  })

  it('flags text typed but not added, and the salary', () => {
    const errors = validatePreferences({
      preferred_roles: [],
      roles_draft: 'Analyst',
      preferred_locations: [],
      locations_draft: '',
      preferred_salary: 'abc',
    })
    expect(errors.roles_draft).toBe('Select Add to add this role, or clear the box.')
    expect(errors.locations_draft).toBe(ok)
    expect(errors.preferred_salary).toBe('Enter an amount in numbers, like 450000.')
  })
})
