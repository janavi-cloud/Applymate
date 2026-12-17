import { AxiosError } from 'axios'
import { describe, expect, it } from 'vitest'
import { readApiError, validationMessage } from './apiErrors'

function failure(status, data, headers = {}) {
  return new AxiosError('failed', 'ERR_BAD_REQUEST', {}, {}, { status, data, headers, statusText: '', config: {} })
}

describe('readApiError', () => {
  it('puts 422 field errors under their fields', () => {
    const error = failure(422, {
      detail: [
        { type: 'string_pattern_mismatch', loc: ['body', 'linkedin_url'], msg: "String should match pattern '…'" },
        { type: 'less_than_equal', loc: ['body', 'notice_period'], msg: 'Input should be less than or equal to 365', ctx: { le: 365 } },
      ],
      code: 'validation_error',
      request_id: 'req-1',
    })
    expect(readApiError(error, { fields: ['linkedin_url', 'notice_period'] })).toEqual({
      status: 422,
      message: null,
      fieldErrors: {
        linkedin_url: "This value isn't in the expected format.",
        notice_period: 'Enter 365 or less.',
      },
    })
  })

  it('maps list items to their list field', () => {
    const error = failure(422, {
      detail: [{ type: 'string_too_short', loc: ['body', 'preferred_roles', 3], msg: 'String should have at least 1 character' }],
    })
    expect(readApiError(error, { fields: ['preferred_roles'] }).fieldErrors).toEqual({
      preferred_roles: "This field can't be empty.",
    })
  })

  it('shows cross-field errors above the form, with friendly text and the reference', () => {
    const error = failure(422, {
      detail: [{ type: 'value_error', loc: ['body'], msg: 'Value error, end_date cannot be before start_date' }],
      request_id: 'req-2',
    })
    expect(readApiError(error, { fields: ['end_date'] })).toEqual({
      status: 422,
      message: "The end date can't be before the start date. (Reference: req-2)",
      fieldErrors: {},
    })
  })

  it('shows errors on fields the form does not have above the form', () => {
    const error = failure(422, { detail: [{ type: 'extra_forbidden', loc: ['body', 'surprise'], msg: 'Extra inputs are not permitted' }] })
    expect(readApiError(error, { fields: ['phone'] }).message).toBe('This field is not accepted.')
  })

  it('explains the database rule error', () => {
    const error = failure(422, { detail: 'A value breaks a data rule', code: 'constraint_violation', request_id: 'req-3' })
    expect(readApiError(error).message).toBe(
      'A value breaks a data rule. Check the dates and numbers and try again. (Reference: req-3)',
    )
  })

  it('puts a 409 conflict under the given field', () => {
    const error = failure(409, { detail: "You already have the skill 'Python'", code: 'conflict' })
    expect(readApiError(error, { conflictField: 'skill_name' })).toEqual({
      status: 409,
      message: null,
      fieldErrors: { skill_name: "You already have the skill 'Python'." },
    })
  })

  it('describes other failures with the existing client message', () => {
    expect(readApiError(failure(404, { detail: 'Record not found', request_id: 'req-4' }))).toEqual({
      status: 404,
      message: 'Record not found (Reference: req-4)',
      fieldErrors: {},
    })
    expect(readApiError(failure(503, { detail: 'Service temporarily unavailable' })).message).toBe(
      'Service temporarily unavailable',
    )
    expect(readApiError(new AxiosError('timeout', 'ECONNABORTED')).message).toBe('The backend took too long to respond')
    expect(readApiError(new AxiosError('Network Error', 'ERR_NETWORK')).message).toBe(
      'Cannot reach the backend at http://api.test. Is it running?',
    )
  })
})

describe('validationMessage', () => {
  it.each([
    [{ type: 'string_too_long', ctx: { max_length: 200 } }, 'Use at most 200 characters.'],
    [{ type: 'too_long', ctx: { max_length: 20 } }, 'Use at most 20 items.'],
    [{ type: 'greater_than_equal', ctx: { ge: 0.0 } }, 'Enter 0 or more.'],
    [{ type: 'decimal_whole_digits', ctx: { whole_digits: 12 } }, 'Use at most 12 digits before the decimal point.'],
    [{ type: 'decimal_max_places', ctx: { decimal_places: 2 } }, 'Use at most 2 digits after the decimal point.'],
    [{ type: 'int_parsing' }, 'Enter a number.'],
    [{ type: 'date_from_datetime_parsing' }, 'Enter a valid date.'],
    [{ type: 'literal_error' }, 'Choose one of the listed options.'],
    [{ type: 'missing' }, 'This field is required.'],
    [{ type: 'value_error', msg: 'Value error, A current job cannot have an end_date' }, "A current job can't have an end date."],
    [{ type: 'value_error', msg: 'Value error, must not be in the future' }, "This date can't be in the future."],
    [{ type: 'value_error', msg: 'Value error, salary_currency cannot be empty' }, "This field can't be empty."],
    [{ type: 'something_new', msg: 'input looks odd' }, 'Input looks odd.'],
  ])('%o → %s', (item, expected) => {
    expect(validationMessage(item)).toBe(expected)
  })
})
