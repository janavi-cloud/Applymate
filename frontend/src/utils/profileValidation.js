// Form rules for the profile pages. The limits match the API schemas and the
// database CHECK rules, so most mistakes are caught before a request. The API
// and the database still check everything. Three rules are stricter than the
// API on purpose (plan §5.1): full name required, phone format (D8) and an end
// date for a past job (D7).

import { CURRENCIES, LIMITS } from './profileOptions'
import { amountText, localToday } from './profileFormat'
import { validateEmail, validateFullName } from './validation'

function text(value) {
  return String(value ?? '').trim()
}

export function validateMaxLength(value, max) {
  return text(value).length > max ? `Use at most ${max} characters.` : null
}

export function validateRequired(value, max, emptyMessage) {
  return text(value) ? validateMaxLength(value, max) : emptyMessage
}

/** Optional contact email: empty is fine, otherwise the sign-in pages' rule. */
export function validateContactEmail(value) {
  return text(value) ? validateEmail(value) : null
}

const PHONE_CHARACTERS = /^[0-9+\-()\s]+$/

export function validatePhone(value) {
  const phone = text(value)
  if (!phone) return null
  if (phone.length > LIMITS.phone || !PHONE_CHARACTERS.test(phone)) {
    return 'Use digits, spaces and + - ( ) only, like +91 98765 43210.'
  }
  const digits = phone.replace(/\D/g, '').length
  if (digits < 7 || digits > 15) return 'Enter a phone number with 7 to 15 digits.'
  return null
}

export function validateUrl(value) {
  const url = text(value)
  if (!url) return null
  if (!/^https?:\/\/\S+$/i.test(url)) return 'Enter the full address, starting with https://'
  return validateMaxLength(url, LIMITS.url)
}

function isCalendarDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3])
}

export function validateBirthDate(value, today = localToday()) {
  const date = text(value)
  if (!date) return null
  if (!isCalendarDate(date)) return 'Enter a valid date.'
  if (date < '1900-01-01') return 'Enter a date from 1 January 1900 onwards.'
  if (date > today) return "The date of birth can't be in the future."
  return null
}

/** Annual amount: up to 12 digits before and 2 after the decimal point. */
export function validateMoney(value) {
  const amount = amountText(value)
  if (!amount) return null
  if (!/^\d+(\.\d+)?$/.test(amount)) return 'Enter an amount in numbers, like 450000.'
  const [whole, fraction = ''] = amount.split('.')
  if (whole.replace(/^0+(?=\d)/, '').length > 12) return 'Use at most 12 digits before the decimal point.'
  if (fraction.length > 2) return 'Use at most 2 digits after the decimal point.'
  return null
}

/** Total experience in years: 0–60, at most one decimal (the database keeps one). */
export function validateYears(value) {
  const years = text(value)
  if (!years) return null
  if (!/^\d+(\.\d+)?$/.test(years)) return 'Enter the number of years, like 2.5.'
  if ((years.split('.')[1] ?? '').length > 1) return 'Use at most one digit after the decimal point.'
  if (Number(years) > 60) return 'Enter a number from 0 to 60.'
  return null
}

export function validateNoticePeriod(value) {
  const days = text(value)
  if (!days) return null
  if (!/^\d+$/.test(days)) return 'Enter a whole number of days, like 30.'
  if (Number(days) > 365) return 'Enter a number from 0 to 365.'
  return null
}

/** One of the offered currencies, or a saved three-letter code that is kept as it is. */
export function validateCurrency(value) {
  const code = text(value)
  return CURRENCIES.includes(code) || /^[A-Z]{3}$/.test(code) ? null : 'Choose a currency.'
}

export function validateGraduationYear(value) {
  const year = text(value)
  if (!year) return null
  if (!/^\d{4}$/.test(year) || Number(year) < 1950 || Number(year) > 2100) return 'Enter a year between 1950 and 2100.'
  return null
}

/** CGPA or percentage: 0–100, at most two decimals (the database keeps two). */
export function validateCgpa(value) {
  const grade = text(value)
  if (!grade) return null
  if (!/^\d+(\.\d+)?$/.test(grade)) return 'Enter a number, like 8.6 or 78.5.'
  if ((grade.split('.')[1] ?? '').length > 2) return 'Use at most two digits after the decimal point.'
  if (Number(grade) > 100) return 'Enter a number from 0 to 100.'
  return null
}

/** Skill names are unique per user, ignoring case and outer spaces (like the API). */
export function findDuplicateSkill(name, skills, ignoreId = null) {
  const key = text(name).toLocaleLowerCase()
  if (!key) return null
  return (skills ?? []).find((skill) => skill.id !== ignoreId && text(skill.skill_name).toLocaleLowerCase() === key) ?? null
}

/** Checks one new item for a list field (preferred roles or locations). */
export function validateListItem(item, items, { noun = 'item' } = {}) {
  const value = text(item)
  if (!value) return `Type a ${noun} first.`
  if (value.length > LIMITS.listItemLength) return `Use at most ${LIMITS.listItemLength} characters.`
  if (items.some((existing) => existing.toLocaleLowerCase() === value.toLocaleLowerCase())) return 'Already in the list.'
  if (items.length >= LIMITS.listItems) return `You can add up to ${LIMITS.listItems}.`
  return null
}

// --- Whole forms -----------------------------------------------------------------

export function validatePersonal(values) {
  return {
    full_name: validateFullName(values.full_name),
    email: validateContactEmail(values.email),
    phone: validatePhone(values.phone),
    date_of_birth: validateBirthDate(values.date_of_birth),
    location: validateMaxLength(values.location, LIMITS.location),
    total_experience: validateYears(values.total_experience),
    professional_summary: validateMaxLength(values.professional_summary, LIMITS.longText),
  }
}

export function validateSalary(values) {
  return {
    salary_currency: validateCurrency(values.salary_currency),
    current_ctc: validateMoney(values.current_ctc),
    expected_ctc: validateMoney(values.expected_ctc),
    notice_period: validateNoticePeriod(values.notice_period),
  }
}

export function validateLinks(values) {
  return {
    linkedin_url: validateUrl(values.linkedin_url),
    github_url: validateUrl(values.github_url),
    portfolio_url: validateUrl(values.portfolio_url),
  }
}

export function validateEducation(values) {
  return {
    degree: validateRequired(values.degree, LIMITS.degree, 'Enter the degree.'),
    institution: validateRequired(values.institution, LIMITS.institution, 'Enter the institution.'),
    specialization: validateMaxLength(values.specialization, LIMITS.specialization),
    graduation_year: validateGraduationYear(values.graduation_year),
    cgpa: validateCgpa(values.cgpa),
  }
}

export function validateExperience(values) {
  const start = text(values.start_date)
  const end = text(values.end_date)
  let startError = null
  if (!start) startError = 'Enter the start date.'
  else if (!isCalendarDate(start)) startError = 'Enter a valid date.'

  let endError = null
  if (!values.is_current) {
    if (!end) endError = 'Enter the end date, or tick "I currently work here".'
    else if (!isCalendarDate(end)) endError = 'Enter a valid date.'
    else if (!startError && end < start) endError = "The end date can't be before the start date."
  }

  return {
    company_name: validateRequired(values.company_name, LIMITS.company, 'Enter the company name.'),
    designation: validateRequired(values.designation, LIMITS.designation, 'Enter your designation.'),
    start_date: startError,
    end_date: endError,
    description: validateMaxLength(values.description, LIMITS.longText),
  }
}

export function validateSkill(values, skills = [], ignoreId = null) {
  const duplicate = findDuplicateSkill(values.skill_name, skills, ignoreId)
  return {
    skill_name: duplicate
      ? `You already have the skill '${duplicate.skill_name}'.`
      : validateRequired(values.skill_name, LIMITS.skillName, 'Enter a skill.'),
    category: validateMaxLength(values.category, LIMITS.category),
  }
}

/** `roles_draft` / `locations_draft` hold text typed but not yet added to the list. */
export function validatePreferences(values) {
  const tooMany = (items) => ((items ?? []).length > LIMITS.listItems ? `You can add up to ${LIMITS.listItems}.` : null)
  return {
    preferred_roles: tooMany(values.preferred_roles),
    roles_draft: text(values.roles_draft) ? 'Select Add to add this role, or clear the box.' : null,
    preferred_locations: tooMany(values.preferred_locations),
    locations_draft: text(values.locations_draft) ? 'Select Add to add this location, or clear the box.' : null,
    preferred_salary: validateMoney(values.preferred_salary),
  }
}
