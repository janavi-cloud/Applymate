const CONTROL_CLASSES =
  'block w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-2 focus:outline-offset-0 focus:outline-indigo-600'

/**
 * A labelled input with optional hint and error text, linked for screen
 * readers (aria-describedby, aria-invalid). `trailing` is rendered inside the
 * input box on the right (e.g. the show/hide password button).
 * `as="textarea"` or `as="select"` (options as children) renders those instead.
 * `required` marks the label with * and sets aria-required (the form still
 * checks the value itself).
 */
export default function FormField({
  id,
  label,
  hint,
  error,
  trailing,
  ref,
  className = '',
  as = 'input',
  required = false,
  children,
  ...inputProps
}) {
  const hintId = hint ? `${id}-hint` : null
  const errorId = error ? `${id}-error` : null
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  const controlProps = {
    id,
    name: id,
    ref,
    'aria-invalid': error ? 'true' : undefined,
    'aria-describedby': describedBy,
    'aria-required': required ? 'true' : undefined,
    className: `${CONTROL_CLASSES} ${error ? 'border-rose-400' : 'border-slate-300'} ${trailing ? 'pr-11' : ''} ${
      as === 'textarea' ? 'min-h-28' : ''
    }`,
    ...inputProps,
  }

  let control
  if (as === 'textarea') control = <textarea {...controlProps} />
  else if (as === 'select') control = <select {...controlProps}>{children}</select>
  else control = <input {...controlProps} />

  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {label}
        {required && (
          <span aria-hidden="true" className="text-rose-700">
            {' '}
            *
          </span>
        )}
      </label>
      <div className="relative mt-1">
        {control}
        {trailing && <div className="absolute inset-y-0 right-0 flex items-center pr-1">{trailing}</div>}
      </div>
      {hint && (
        <p id={hintId} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-sm text-rose-700">
          {error}
        </p>
      )}
    </div>
  )
}
