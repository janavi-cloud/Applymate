/**
 * Several checkboxes for one list value (work modes, employment types), grouped
 * with a fieldset and legend. The value keeps the order of `options`.
 */
export default function CheckboxGroup({ id, legend, hint, options, value = [], onChange, error, ref }) {
  const hintId = hint ? `${id}-hint` : null
  const errorId = error ? `${id}-error` : null
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  function toggle(optionValue, checked) {
    const chosen = new Set(value)
    if (checked) chosen.add(optionValue)
    else chosen.delete(optionValue)
    onChange(options.map((option) => option.value).filter((item) => chosen.has(item)))
  }

  return (
    <fieldset id={id} aria-describedby={describedBy} aria-invalid={error ? 'true' : undefined}>
      <legend className="text-sm font-medium text-slate-800">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
        {options.map((option, index) => {
          const inputId = `${id}-${option.value}`
          return (
            <div key={option.value} className="flex items-center gap-2">
              <input
                id={inputId}
                ref={index === 0 ? ref : undefined}
                type="checkbox"
                checked={value.includes(option.value)}
                onChange={(event) => toggle(option.value, event.target.checked)}
                className="size-4 rounded border-slate-300 accent-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              />
              <label htmlFor={inputId} className="text-sm text-slate-800">
                {option.label}
              </label>
            </div>
          )
        })}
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
    </fieldset>
  )
}
