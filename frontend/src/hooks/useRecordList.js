import { useCallback, useLayoutEffect, useState } from 'react'
import { createRecord, deleteRecord, recordPath, updateRecord } from '../services/profileService'
import { formValuesFrom, recordPayload, FORM_FIELDS } from '../utils/profileFormat'
import { useApiResource } from './useApiResource'
import { useForm } from './useForm'

/**
 * One kind of record (education, experience, skills): the list from the API
 * plus add, update and delete. After each change the list is loaded again, so
 * it always shows the server's data in the server's order.
 */
export function useRecordList(kind) {
  const list = useApiResource(recordPath(kind))
  const { refresh } = list

  const create = useCallback(
    async (body) => {
      const record = await createRecord(kind, body)
      refresh()
      return record
    },
    [kind, refresh],
  )

  const update = useCallback(
    async (id, body) => {
      const record = await updateRecord(kind, id, body)
      refresh()
      return record
    },
    [kind, refresh],
  )

  const remove = useCallback(
    async (id) => {
      await deleteRecord(kind, id)
      refresh()
    },
    [kind, refresh],
  )

  return { ...list, records: Array.isArray(list.data) ? list.data : [], create, update, remove }
}

/**
 * The form for adding (record = null) or editing one record. `onSave(body)`
 * resolves to { ok: true } or { ok: false, message, fieldErrors }.
 */
export function useRecordForm({ kind, record, validate, onSave, onDirtyChange }) {
  const form = useForm(formValuesFrom(record, FORM_FIELDS[kind]), validate)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const dirty = form.isDirty

  // Reported in the same commit as the change, so the unsaved-changes guard is never a render behind.
  useLayoutEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  const onSubmit = form.handleSubmit(async (values) => {
    setBusy(true)
    setError(null)
    const result = await onSave(recordPayload(kind, values, { create: !record }))
    if (result.ok) return // the list closes this form
    setBusy(false)
    form.setServerErrors(result.fieldErrors)
    setError(result.message)
  })

  return { form, busy, error, onSubmit }
}
