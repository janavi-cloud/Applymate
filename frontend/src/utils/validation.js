// Form rules for the sign-in pages. The password rule matches the Supabase
// project setting (minimum 8, letters and digits), so the server enforces it too.

export const NAME_MAX_LENGTH = 200 // profiles.full_name limit
export const EMAIL_MAX_LENGTH = 254
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_BYTES = 72 // Supabase (bcrypt) limit

export const PASSWORD_HINT = `At least ${PASSWORD_MIN_LENGTH} characters, with at least one letter and one number.`

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const LETTER = /[A-Za-z]/
const DIGIT = /[0-9]/

export function validateFullName(value) {
  const name = (value ?? '').trim()
  if (!name) return 'Enter your full name.'
  if (name.length > NAME_MAX_LENGTH) return `Use at most ${NAME_MAX_LENGTH} characters.`
  return null
}

export function validateEmail(value) {
  const email = (value ?? '').trim()
  if (!email) return 'Enter your email address.'
  if (email.length > EMAIL_MAX_LENGTH || !EMAIL_SHAPE.test(email)) {
    return 'Enter a valid email address, like name@example.com.'
  }
  return null
}

/** For new passwords (registration and reset). Passwords are never trimmed. */
export function validateNewPassword(value) {
  const password = value ?? ''
  if (!password) return 'Enter a password.'
  if (password.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters.`
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return `Use a shorter password (at most ${PASSWORD_MAX_BYTES} characters).`
  }
  if (!LETTER.test(password) || !DIGIT.test(password)) return 'Include at least one letter and one number.'
  return null
}

export function validatePasswordConfirmation(password, confirmation) {
  if (!confirmation) return 'Enter the password again.'
  if (password !== confirmation) return 'The passwords do not match.'
  return null
}

/** For signing in: any existing password is accepted by the form. */
export function validateCurrentPassword(value) {
  return value ? null : 'Enter your password.'
}
