// Turns a failed API request into what a form shows: messages under fields
// (422 validation, 409 duplicate) and one message above the form.

import { describeApiError } from './api'

const REQUEST_ID_SHAPE = /^[A-Za-z0-9._-]{1,64}$/
const DATA_RULE_DETAIL = 'A value breaks a data rule'

// Messages the API's cross-field checks send (after "Value error, ").
const KNOWN_MESSAGES = {
  'end_date cannot be before start_date': "The end date can't be before the start date.",
  'A current job cannot have an end_date': "A current job can't have an end date.",
  'must not be in the future': "This date can't be in the future.",
  'must be a valid e-mail address': 'Enter a valid email address.',
}

function sentence(textValue) {
  const value = String(textValue ?? '').trim()
  if (!value) return 'This value was not accepted.'
  const capitalised = value[0].toUpperCase() + value.slice(1)
  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`
}

function number(value) {
  return Number.isFinite(Number(value)) ? String(Number(value)) : String(value)
}

function valueErrorText(message) {
  const plain = String(message ?? '').replace(/^Value error,\s*/, '')
  if (KNOWN_MESSAGES[plain]) return KNOWN_MESSAGES[plain]
  if (/^\w+ cannot be empty$/.test(plain)) return "This field can't be empty."
  return sentence(plain)
}

/** A friendly sentence for one item of a 422 `detail` list. */
export function validationMessage(item) {
  const ctx = item?.ctx ?? {}
  switch (item?.type) {
    case 'string_too_long':
      return `Use at most ${ctx.max_length} characters.`
    case 'string_too_short':
      return "This field can't be empty."
    case 'too_long':
      return `Use at most ${ctx.max_length} items.`
    case 'string_pattern_mismatch':
      return "This value isn't in the expected format."
    case 'greater_than_equal':
      return `Enter ${number(ctx.ge)} or more.`
    case 'less_than_equal':
      return `Enter ${number(ctx.le)} or less.`
    case 'decimal_whole_digits':
      return `Use at most ${ctx.whole_digits} digits before the decimal point.`
    case 'decimal_max_places':
      return `Use at most ${ctx.decimal_places} digits after the decimal point.`
    case 'int_parsing':
    case 'int_from_float':
    case 'float_parsing':
    case 'decimal_parsing':
      return 'Enter a number.'
    case 'date_parsing':
    case 'date_from_datetime_parsing':
    case 'date_type':
      return 'Enter a valid date.'
    case 'literal_error':
      return 'Choose one of the listed options.'
    case 'missing':
      return 'This field is required.'
    case 'extra_forbidden':
      return 'This field is not accepted.'
    case 'value_error':
      return valueErrorText(item.msg)
    default:
      return sentence(item?.msg)
  }
}

function withReference(message, error) {
  const requestId = error.response?.data?.request_id ?? error.response?.headers?.['x-request-id']
  return typeof requestId === 'string' && REQUEST_ID_SHAPE.test(requestId)
    ? `${message} (Reference: ${requestId})`
    : message
}

/**
 * Reads a failed request.
 * `fields`: the form's field names (422 errors on them go under the field).
 * `conflictField`: the field a 409 Conflict belongs to (the skill name).
 * Returns { status, message, fieldErrors }; message is null when every
 * problem is shown under a field.
 */
export function readApiError(error, { fields = [], conflictField = null } = {}) {
  const status = error?.response?.status ?? null
  const detail = error?.response?.data?.detail
  const fieldErrors = {}

  if (status === 422 && Array.isArray(detail)) {
    const formMessages = []
    for (const item of detail) {
      const [where, name] = Array.isArray(item?.loc) ? item.loc : []
      const message = validationMessage(item)
      if (where === 'body' && typeof name === 'string' && fields.includes(name)) {
        fieldErrors[name] ??= message
      } else if (!formMessages.includes(message)) {
        formMessages.push(message)
      }
    }
    const message = formMessages.length ? withReference(formMessages.join(' '), error) : null
    return { status, message, fieldErrors }
  }

  if (status === 422 && detail === DATA_RULE_DETAIL) {
    return {
      status,
      message: withReference('A value breaks a data rule. Check the dates and numbers and try again.', error),
      fieldErrors,
    }
  }

  if (status === 409 && conflictField && typeof detail === 'string') {
    fieldErrors[conflictField] = sentence(detail)
    return { status, message: null, fieldErrors }
  }

  return { status, message: error ? describeApiError(error) : 'Something went wrong.', fieldErrors }
}
