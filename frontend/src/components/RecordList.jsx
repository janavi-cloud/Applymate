import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useUnsavedChanges } from '../context/unsavedChanges'
import { useRecordList } from '../hooks/useRecordList'
import { readApiError } from '../services/apiErrors'
import { FORM_FIELDS } from '../utils/profileFormat'
import Alert from './Alert'
import ConfirmInline from './ConfirmInline'
import ResourceStatus from './ResourceStatus'
import SubmitButton from './SubmitButton'

const GONE_MESSAGE = 'This entry no longer exists. The list has been refreshed.'
const OTHER_GROUP = 'Other'

const SECONDARY_BUTTON =
  'inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60'

function capitalise(text) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function itemId(kind, id) {
  return `${kind}-item-${id}`
}

function deleteButtonId(kind, id) {
  return `${kind}-delete-${id}`
}

/** Groups records by label, keeping the server's order; records without a label go last under "Other". */
function groupRecords(records, groupBy) {
  if (!groupBy) return [{ label: null, items: records }]
  const groups = new Map()
  for (const record of records) {
    const label = groupBy(record) || OTHER_GROUP
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(record)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => Number(a === OTHER_GROUP) - Number(b === OTHER_GROUP))
    .map(([label, items]) => ({ label, items }))
}

/** The form around a record's fields: error message, required note, Save and Cancel. */
export function RecordFormShell({ onSubmit, onCancel, busy, error, children }) {
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-xs text-slate-500">
        <span aria-hidden="true" className="text-rose-700">
          *
        </span>{' '}
        Required
      </p>
      {children}
      <div className="flex flex-wrap gap-2">
        <SubmitButton busy={busy} busyLabel="Saving…" fullWidth={false}>
          Save
        </SubmitButton>
        <button type="button" onClick={onCancel} disabled={busy} className={SECONDARY_BUTTON}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/**
 * A list of the user's records (education, experience or skills) with add,
 * inline edit and delete. One form is open at a time; switching away from a
 * form with unsaved changes asks first. `Form` receives
 * { record, records, onSave, onCancel, onDirtyChange }.
 */
export default function RecordList({
  kind,
  title,
  intro,
  noun,
  addLabel,
  emptyText,
  emptyExtra = null,
  Form,
  renderSummary,
  describe,
  groupBy = null,
  conflictField = null,
  onChanged,
}) {
  const list = useRecordList(kind)
  const [editing, setEditing] = useState(null) // null, 'new' or a record id
  const [formDirty, setFormDirty] = useState(false)
  const [pendingSwitch, setPendingSwitch] = useState(null) // { target } while asking to discard changes
  const [confirmingDelete, setConfirmingDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [message, setMessage] = useState(null)
  const heading = useRef(null)
  const focusAfterRefresh = useRef(null)
  const headingId = `${kind}-heading`
  const fields = FORM_FIELDS[kind]

  useUnsavedChanges(`records-${kind}`, editing !== null && formDirty)

  // After a change, move focus to the changed entry (or the heading) once the new list is shown.
  useEffect(() => {
    const target = focusAfterRefresh.current
    if (!target || list.status !== 'ready') return
    focusAfterRefresh.current = null
    const element = target === 'heading' ? null : document.getElementById(itemId(kind, target))
    ;(element ?? heading.current)?.focus()
  }, [kind, list.status, list.data])

  const close = useCallback(() => {
    setEditing(null)
    setFormDirty(false)
    setPendingSwitch(null)
  }, [])

  function open(target) {
    if (editing !== null && formDirty) {
      setPendingSwitch({ target })
      return
    }
    setMessage(null)
    setConfirmingDelete(null)
    setPendingSwitch(null)
    setFormDirty(false)
    setEditing(target)
  }

  function cancelForm() {
    if (formDirty) setPendingSwitch({ target: null })
    else {
      close()
      heading.current?.focus()
    }
  }

  function discardChanges() {
    const { target } = pendingSwitch
    setPendingSwitch(null)
    setFormDirty(false)
    setMessage(null)
    setConfirmingDelete(null)
    setEditing(target)
    if (target === null) heading.current?.focus()
  }

  async function save(body) {
    const isNew = editing === 'new'
    try {
      const record = isNew ? await list.create(body) : await list.update(editing, body)
      focusAfterRefresh.current = record?.id ?? 'heading'
      setMessage({ tone: 'success', text: isNew ? `${capitalise(noun)} added.` : `${capitalise(noun)} updated.` })
      close()
      onChanged?.()
      return { ok: true }
    } catch (error) {
      const result = readApiError(error, { fields, conflictField })
      if (!isNew && result.status === 404) {
        focusAfterRefresh.current = 'heading'
        setMessage({ tone: 'info', text: GONE_MESSAGE })
        close()
        list.refresh()
        onChanged?.()
        return { ok: true }
      }
      return { ok: false, ...result }
    }
  }

  async function remove(record) {
    setDeleting(true)
    try {
      await list.remove(record.id)
      setMessage({ tone: 'success', text: `Deleted ${describe(record)}.` })
    } catch (error) {
      const result = readApiError(error)
      if (result.status !== 404) {
        setDeleting(false)
        setMessage({ tone: 'error', text: `We couldn't delete ${describe(record)}. ${result.message}` })
        return
      }
      setMessage({ tone: 'info', text: GONE_MESSAGE })
      list.refresh()
    }
    setDeleting(false)
    setConfirmingDelete(null)
    focusAfterRefresh.current = 'heading'
    onChanged?.()
  }

  const ready = list.status === 'ready'
  const records = list.records
  const formProps = { records, onSave: save, onCancel: cancelForm, onDirtyChange: setFormDirty }

  return (
    <section aria-labelledby={headingId} className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={headingId} ref={heading} tabIndex={-1} className="text-base font-semibold focus:outline-none">
            {title}
          </h2>
          {intro && <p className="mt-1 text-sm text-slate-600">{intro}</p>}
        </div>
        {ready && editing !== 'new' && (
          <button type="button" onClick={() => open('new')} className={SECONDARY_BUTTON}>
            <Plus aria-hidden="true" className="size-4" />
            {addLabel}
          </button>
        )}
      </div>

      <div className="mt-4 space-y-4">
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        {pendingSwitch && (
          <ConfirmInline
            question="You have unsaved changes in the open form. Discard them?"
            confirmLabel="Discard changes"
            cancelLabel="Keep editing"
            onConfirm={discardChanges}
            onCancel={() => setPendingSwitch(null)}
          />
        )}
        <ResourceStatus resource={list} failure={`We couldn't load your ${title.toLowerCase()}.`} />

        {editing === 'new' && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-4">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">{addLabel}</h3>
            <Form record={null} {...formProps} />
          </div>
        )}

        {ready && records.length === 0 && editing !== 'new' && (
          <div className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-600">
            <p>{emptyText}</p>
            {emptyExtra}
          </div>
        )}

        {ready &&
          records.length > 0 &&
          groupRecords(records, groupBy).map((group) => (
            <div key={group.label ?? 'all'}>
              {group.label && <h3 className="mb-2 text-sm font-semibold text-slate-700">{group.label}</h3>}
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {group.items.map((record) => (
                  <li
                    key={record.id}
                    id={itemId(kind, record.id)}
                    tabIndex={-1}
                    className="px-4 py-3 focus:outline-2 focus:outline-indigo-600"
                  >
                    {editing === record.id ? (
                      <Form record={record} {...formProps} />
                    ) : (
                      <>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 text-sm">{renderSummary(record)}</div>
                          <div className="flex shrink-0 gap-2">
                            <button
                              type="button"
                              onClick={() => open(record.id)}
                              aria-label={`Edit ${describe(record)}`}
                              className={SECONDARY_BUTTON}
                            >
                              <Pencil aria-hidden="true" className="size-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              id={deleteButtonId(kind, record.id)}
                              onClick={() => {
                                setMessage(null)
                                setConfirmingDelete(record.id)
                              }}
                              aria-label={`Delete ${describe(record)}`}
                              className={SECONDARY_BUTTON}
                            >
                              <Trash2 aria-hidden="true" className="size-3.5" />
                              Delete
                            </button>
                          </div>
                        </div>
                        {confirmingDelete === record.id && (
                          <div className="mt-3">
                            <ConfirmInline
                              question={`Delete ${describe(record)}?`}
                              onConfirm={() => remove(record)}
                              onCancel={() => {
                                setConfirmingDelete(null)
                                document.getElementById(deleteButtonId(kind, record.id))?.focus()
                              }}
                              busy={deleting}
                            />
                          </div>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </div>
    </section>
  )
}
