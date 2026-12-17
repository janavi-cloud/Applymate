import { Plus, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { LIMITS } from '../utils/profileOptions'
import { validateListItem } from '../utils/profileValidation'

/**
 * A short list of texts (preferred roles, locations): type a value, then Add
 * (or press Enter); each item has a Remove button. The typed text is part of
 * the form (`draft`), so the form can tell the user about text not yet added.
 */
export default function TagListField({
  id,
  label,
  hint,
  noun = 'item',
  items = [],
  onItemsChange,
  draft = '',
  onDraftChange,
  error,
  ref,
  max = LIMITS.listItems,
}) {
  const [addError, setAddError] = useState(null)
  const input = useRef(null)
  const shownError = addError ?? error
  const hintId = `${id}-hint`
  const errorId = shownError ? `${id}-error` : null

  function setInput(element) {
    input.current = element
    if (typeof ref === 'function') ref(element)
  }

  function add() {
    const problem = validateListItem(draft, items, { noun })
    if (problem) {
      setAddError(problem)
      input.current?.focus()
      return
    }
    onItemsChange([...items, draft.trim()])
    onDraftChange('')
    setAddError(null)
    input.current?.focus()
  }

  function remove(index) {
    onItemsChange(items.filter((_, position) => position !== index))
    setAddError(null)
    input.current?.focus()
  }

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id={id}
          name={id}
          ref={setInput}
          value={draft}
          maxLength={LIMITS.listItemLength + 50}
          onChange={(event) => {
            onDraftChange(event.target.value)
            setAddError(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              add()
            }
          }}
          aria-invalid={shownError ? 'true' : undefined}
          aria-describedby={[hintId, errorId].filter(Boolean).join(' ')}
          className={`block w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-2 focus:outline-offset-0 focus:outline-indigo-600 ${
            shownError ? 'border-rose-400' : 'border-slate-300'
          }`}
        />
        <button
          type="button"
          onClick={add}
          aria-label={`Add ${noun}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <Plus aria-hidden="true" className="size-4" />
          Add
        </button>
      </div>
      <p id={hintId} className="mt-1 text-xs text-slate-500">
        {hint ? `${hint} ` : ''}
        {items.length} of {max} added.
      </p>
      {shownError && (
        <p id={errorId} className="mt-1 text-sm text-rose-700">
          {shownError}
        </p>
      )}
      {items.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={`${label} added`}>
          {items.map((item, index) => (
            <li
              key={`${item}-${index}`}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-50 py-1 pr-1 pl-3 text-sm text-indigo-900"
            >
              <span className="break-all">{item}</span>
              <button
                type="button"
                onClick={() => remove(index)}
                aria-label={`Remove ${item}`}
                className="rounded-full p-1 text-indigo-700 hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
