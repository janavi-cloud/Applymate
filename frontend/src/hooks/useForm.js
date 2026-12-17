import { useLayoutEffect, useRef, useState } from 'react'

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Small form helper. `validate(values)` returns { field: message | null }.
 * A field's error shows once the user has left the field or submitted the
 * form; on submit the first invalid field gets focus.
 *
 * For forms that edit saved data: `reset(values)` makes `values` the new
 * saved baseline, `isDirty` says whether anything differs from it, and
 * `setServerErrors({ field: message })` shows the API's messages under the
 * fields (each one clears when that field changes).
 */
export function useForm(initialValues, validate) {
  const [values, setValues] = useState(initialValues)
  const [baseline, setBaseline] = useState(initialValues)
  const [touched, setTouched] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [serverErrors, setServerErrorsState] = useState({})
  const [focusRequest, setFocusRequest] = useState(null)
  const inputs = useRef({})

  // Focus in the commit that shows the server errors (the form may have been
  // disabled while saving, and a disabled field can't take focus before that).
  useLayoutEffect(() => {
    if (focusRequest) inputs.current[focusRequest.name]?.focus()
  }, [focusRequest])

  const errors = validate(values)
  const isDirty = Object.keys(values).some((name) => !same(values[name], baseline[name]))

  function errorFor(name) {
    if (serverErrors[name]) return serverErrors[name]
    return submitted || touched[name] ? (errors[name] ?? undefined) : undefined
  }

  function setValue(name, value) {
    setValues((current) => ({ ...current, [name]: value }))
    setServerErrorsState((current) => {
      if (!(name in current)) return current
      const next = { ...current }
      delete next[name]
      return next
    })
  }

  /** A ref callback that registers the element for focus under one or more field names. */
  function register(...names) {
    return (element) => {
      for (const name of names) inputs.current[name] = element
    }
  }

  function field(name) {
    return {
      id: name,
      value: values[name],
      error: errorFor(name),
      onChange: (event) => {
        const { value } = event.target
        setValue(name, value)
      },
      onBlur: () => setTouched((current) => ({ ...current, [name]: true })),
      ref: register(name),
    }
  }

  function checkbox(name) {
    return {
      id: name,
      checked: Boolean(values[name]),
      onChange: (event) => setValue(name, event.target.checked),
      ref: register(name),
    }
  }

  function handleSubmit(onValid) {
    return async (event) => {
      event.preventDefault()
      setSubmitted(true)
      const firstInvalid = Object.keys(initialValues).find((name) => errors[name])
      if (firstInvalid) {
        inputs.current[firstInvalid]?.focus()
        return
      }
      await onValid(values)
    }
  }

  /** Empties the given fields (used for passwords after every attempt) and hides their errors. */
  function clear(names) {
    setValues((current) => ({ ...current, ...Object.fromEntries(names.map((name) => [name, ''])) }))
    setTouched((current) => ({ ...current, ...Object.fromEntries(names.map((name) => [name, false])) }))
    setSubmitted(false)
  }

  /** Makes `nextValues` the saved state of the form (after loading or saving). */
  function reset(nextValues) {
    setValues(nextValues)
    setBaseline(nextValues)
    setTouched({})
    setSubmitted(false)
    setServerErrorsState({})
  }

  /** Shows the API's messages under their fields and focuses the first one. */
  function setServerErrors(messages) {
    const found = Object.fromEntries(Object.entries(messages ?? {}).filter(([, message]) => message))
    setServerErrorsState(found)
    const first = Object.keys(initialValues).find((name) => found[name])
    if (first) setFocusRequest({ name: first })
  }

  return { values, baseline, isDirty, field, checkbox, errorFor, setValue, register, handleSubmit, clear, reset, setServerErrors }
}
