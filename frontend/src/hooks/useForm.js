import { useRef, useState } from 'react'

/**
 * Small form helper. `validate(values)` returns { field: message | null }.
 * A field's error shows once the user has left the field or submitted the
 * form; on submit the first invalid field gets focus.
 */
export function useForm(initialValues, validate) {
  const [values, setValues] = useState(initialValues)
  const [touched, setTouched] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const inputs = useRef({})

  const errors = validate(values)

  function field(name) {
    return {
      id: name,
      value: values[name],
      error: submitted || touched[name] ? (errors[name] ?? undefined) : undefined,
      onChange: (event) => {
        const { value } = event.target
        setValues((current) => ({ ...current, [name]: value }))
      },
      onBlur: () => setTouched((current) => ({ ...current, [name]: true })),
      ref: (element) => {
        inputs.current[name] = element
      },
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

  return { values, field, handleSubmit, clear }
}
