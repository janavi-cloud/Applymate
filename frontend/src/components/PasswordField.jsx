import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import FormField from './FormField'

/** A password input with a working show/hide button. */
export default function PasswordField(props) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye

  return (
    <FormField
      {...props}
      type={visible ? 'text' : 'password'}
      spellCheck={false}
      autoCapitalize="off"
      trailing={
        <button
          type="button"
          onClick={() => setVisible((shown) => !shown)}
          aria-label={visible ? `Hide ${props.label.toLowerCase()}` : `Show ${props.label.toLowerCase()}`}
          aria-pressed={visible}
          aria-controls={props.id}
          className="rounded p-2 text-slate-500 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          <Icon aria-hidden="true" className="size-4" />
        </button>
      }
    />
  )
}
