// Fixed choices, limits and links for the profile pages. The values and limits
// match the API schemas (backend/app/schemas) and the database CHECK rules.

export const EMPLOYMENT_TYPES = Object.freeze([
  { value: 'full_time', label: 'Full-time' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'internship', label: 'Internship' },
  { value: 'contract', label: 'Contract' },
  { value: 'freelance', label: 'Freelance' },
  { value: 'temporary', label: 'Temporary' },
])

export const WORK_MODES = Object.freeze([
  { value: 'onsite', label: 'On-site' },
  { value: 'remote', label: 'Remote' },
  { value: 'hybrid', label: 'Hybrid' },
])

export const PROFICIENCY_LEVELS = Object.freeze([
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'expert', label: 'Expert' },
])

/** Salary currencies offered in the form (decision D5). INR is the default. */
export const CURRENCIES = Object.freeze(['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'CAD', 'AUD'])

export const SKILL_CATEGORY_SUGGESTIONS = Object.freeze([
  'Programming languages',
  'Frameworks and libraries',
  'Databases',
  'Cloud and DevOps',
  'Tools',
  'Soft skills',
])

export const LIMITS = Object.freeze({
  fullName: 200,
  phone: 30,
  location: 200,
  url: 500,
  longText: 5000,
  degree: 200,
  institution: 300,
  specialization: 200,
  company: 200,
  designation: 200,
  skillName: 100,
  category: 50,
  listItems: 20,
  listItemLength: 100,
})

/** Label of an option value, or the value itself if it is not a known option. */
export function optionLabel(options, value) {
  return options.find((option) => option.value === value)?.label ?? value
}

// --- Profile completion ------------------------------------------------------
// GET /api/dashboard/stats lists missing items by these exact labels
// (backend/app/services/dashboard_service.py). Each one links to where it is fixed.

export const RESUME_COMPLETION_ITEM = 'An uploaded resume'

export const COMPLETION_LINKS = Object.freeze({
  'Full name': '/profile#full_name',
  'E-mail': '/profile#email',
  'Phone number': '/profile#phone',
  Location: '/profile#location',
  'Professional summary': '/profile#professional_summary',
  'Total experience': '/profile#total_experience',
  'Current CTC': '/profile#current_ctc',
  'Expected CTC': '/profile#expected_ctc',
  'Notice period': '/profile#notice_period',
  'LinkedIn profile': '/profile#linkedin_url',
  'At least one education entry': '/profile/education',
  'At least one work experience entry (or total experience 0 for freshers)': '/profile/experience',
  'At least one skill': '/profile/skills',
  'Preferred roles': '/profile/preferences',
})

/** Field ids on /profile that a link may focus through the URL hash. */
export const PROFILE_PAGE_FIELD_IDS = Object.freeze(
  new Set([
    'full_name',
    'email',
    'phone',
    'date_of_birth',
    'location',
    'total_experience',
    'professional_summary',
    'salary_currency',
    'current_ctc',
    'expected_ctc',
    'notice_period',
    'linkedin_url',
    'github_url',
    'portfolio_url',
  ]),
)

/** Sections of the profile, in the order of the section navigation. */
export const PROFILE_SECTIONS = Object.freeze([
  { to: '/profile', label: 'My profile', end: true },
  { to: '/profile/education', label: 'Education' },
  { to: '/profile/experience', label: 'Experience' },
  { to: '/profile/skills', label: 'Skills' },
  { to: '/profile/preferences', label: 'Preferences' },
])
