// Conversions between API values and form values, the changed-field diff, and
// display formatting for the profile pages.

// What kind of value each API field holds. Field names are unique across the
// profile, preferences, education, experience and skills.
export const FIELD_TYPES = Object.freeze({
  // profile
  full_name: 'text',
  email: 'text',
  phone: 'text',
  date_of_birth: 'date',
  location: 'text',
  total_experience: 'decimal',
  professional_summary: 'text',
  salary_currency: 'code',
  current_ctc: 'money',
  expected_ctc: 'money',
  notice_period: 'integer',
  linkedin_url: 'text',
  github_url: 'text',
  portfolio_url: 'text',
  // preferences
  preferred_roles: 'list',
  preferred_locations: 'list',
  preferred_work_mode: 'list',
  preferred_employment_type: 'list',
  preferred_salary: 'money',
  // education
  degree: 'text',
  institution: 'text',
  specialization: 'text',
  graduation_year: 'integer',
  cgpa: 'decimal',
  // experience
  company_name: 'text',
  designation: 'text',
  employment_type: 'text',
  start_date: 'date',
  end_date: 'date',
  is_current: 'boolean',
  description: 'text',
  // skills
  skill_name: 'text',
  proficiency_level: 'text',
  category: 'text',
})

/** The fields each form edits and sends. Nothing else is ever sent. */
export const FORM_FIELDS = Object.freeze({
  personal: ['full_name', 'email', 'phone', 'date_of_birth', 'location', 'total_experience', 'professional_summary'],
  salary: ['salary_currency', 'current_ctc', 'expected_ctc', 'notice_period'],
  links: ['linkedin_url', 'github_url', 'portfolio_url'],
  preferences: [
    'preferred_roles',
    'preferred_locations',
    'preferred_work_mode',
    'preferred_employment_type',
    'preferred_salary',
  ],
  education: ['degree', 'institution', 'specialization', 'graduation_year', 'cgpa'],
  experience: ['company_name', 'designation', 'employment_type', 'start_date', 'end_date', 'is_current', 'description'],
  skills: ['skill_name', 'proficiency_level', 'category'],
})

/** Money as typed: commas and spaces are allowed while typing and removed here. */
export function amountText(value) {
  return String(value ?? '').trim().replace(/[,\s]/g, '')
}

/** API value -> form value (form values are strings, booleans or lists of strings). */
export function toFormValue(name, value) {
  const type = FIELD_TYPES[name]
  if (type === 'boolean') return Boolean(value)
  if (type === 'list') return Array.isArray(value) ? value.map(String) : []
  if (value === null || value === undefined) return ''
  return String(value)
}

/** Form value -> the value the API expects (trimmed; empty optional values become null). */
export function toApiValue(name, value) {
  const type = FIELD_TYPES[name]
  if (type === 'boolean') return Boolean(value)
  if (type === 'list') return (Array.isArray(value) ? value : []).map((item) => String(item).trim()).filter(Boolean)
  if (type === 'money') {
    const text = amountText(value)
    return text ? Number(text) : null
  }
  const text = String(value ?? '').trim()
  if (type === 'code') return text.toUpperCase()
  if (type === 'decimal' || type === 'integer') return text ? Number(text) : null
  return text || null
}

/** Form values for `fields`, taken from an API object (or empty when there is none). */
export function formValuesFrom(source, fields) {
  return Object.fromEntries(fields.map((name) => [name, toFormValue(name, source?.[name])]))
}

function sameValue(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** The fields whose value differs from the baseline, as API values (for partial updates). */
export function changedFields(values, baseline, fields) {
  const changes = {}
  for (const name of fields) {
    const next = toApiValue(name, values[name])
    if (!sameValue(next, toApiValue(name, baseline[name]))) changes[name] = next
  }
  return changes
}

/**
 * The request body for a record. A new record leaves out empty optional
 * fields; an update sends every field, with null for cleared ones. A current
 * job never sends an end date.
 */
export function recordPayload(kind, values, { create }) {
  const body = {}
  for (const name of FORM_FIELDS[kind]) {
    const value = toApiValue(name, values[name])
    if (create && value === null) continue
    body[name] = value
  }
  if (kind === 'experience' && body.is_current) {
    if (create) delete body.end_date
    else body.end_date = null
  }
  return body
}

// --- Display -------------------------------------------------------------------

/** "₹4,50,000" (Indian grouping for INR), "$450,000" for other currencies. */
export function formatMoney(amount, currency = 'INR') {
  if (amount === null || amount === undefined || amount === '' || !Number.isFinite(Number(amount))) return null
  const value = Number(amount)
  const code = /^[A-Z]{3}$/.test(currency ?? '') ? currency : 'INR'
  const decimals = Number.isInteger(value) ? 0 : 2
  return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency: code,
    minimumFractionDigits: decimals,
    maximumFractionDigits: 2,
  }).format(value)
}

/** 450000 -> "4.5 LPA" (lakhs per annum). */
export function formatLpa(amount) {
  const lakhs = Math.round((Number(amount) / 100000) * 100) / 100
  return `${lakhs} LPA`
}

/** Hint under a money field: "₹4,50,000 a year (4.5 LPA)". Null if the text is not a valid amount. */
export function moneyHint(text, currency) {
  const clean = amountText(text)
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null
  const amount = Number(clean)
  const formatted = formatMoney(amount, currency)
  return currency === 'INR' ? `${formatted} a year (${formatLpa(amount)})` : `${formatted} a year`
}

const monthYear = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' })

/** "2022-01-15" -> "Jan 2022" (read as a calendar date, not shifted by time zone). */
export function formatMonthYear(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) return null
  return monthYear.format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
}

/** "Jan 2022 – Present", "Jan 2020 – Dec 2021". */
export function formatDateRange(start, end, isCurrent) {
  const from = formatMonthYear(start) ?? 'Start date not set'
  const to = isCurrent ? 'Present' : (formatMonthYear(end) ?? 'End date not set')
  return `${from} – ${to}`
}

/** Today's date in the user's time zone, as YYYY-MM-DD. */
export function localToday(now = new Date()) {
  const pad = (number) => String(number).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** A saved web address as a link target, or null: only http(s) addresses become links. */
export function safeHref(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim())) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}
