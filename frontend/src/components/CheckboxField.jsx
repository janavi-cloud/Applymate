/** A labelled checkbox with an optional hint (e.g. "I currently work here"). */
export default function CheckboxField({ id, label, hint, checked, onChange, ref, disabled = false, className = '' }) {
  const hintId = hint ? `${id}-hint` : undefined
  return (
    <div className={`flex items-start gap-2 ${className}`}>
      <input
        id={id}
        name={id}
        ref={ref}
        type="checkbox"
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-describedby={hintId}
        className="mt-0.5 size-4 rounded border-slate-300 accent-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      />
      <div>
        <label htmlFor={id} className="text-sm font-medium text-slate-800">
          {label}
        </label>
        {hint && (
          <p id={hintId} className="text-xs text-slate-500">
            {hint}
          </p>
        )}
      </div>
    </div>
  )
}
