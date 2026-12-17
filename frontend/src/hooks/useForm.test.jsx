import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useForm } from './useForm'

const required = (values) => ({ name: values.name.trim() ? null : 'Enter a name.' })

function Harness({ onValid = () => {}, expose }) {
  const form = useForm({ name: '', current: false, tags: [] }, required)
  expose?.(form)
  const name = form.field('name')
  return (
    <form onSubmit={form.handleSubmit(onValid)} noValidate>
      <label htmlFor="name">Name</label>
      <input {...name} error={undefined} aria-invalid={name.error ? 'true' : undefined} />
      {name.error && <p>{name.error}</p>}
      <label htmlFor="current">Current</label>
      <input type="checkbox" {...form.checkbox('current')} />
      <output data-testid="state">
        {JSON.stringify({ values: form.values, dirty: form.isDirty })}
      </output>
      <button type="submit">Save</button>
    </form>
  )
}

function state() {
  return JSON.parse(screen.getByTestId('state').textContent)
}

describe('useForm', () => {
  it('keeps the Phase 4 behaviour: errors after submit, focus on the first invalid field', async () => {
    const onValid = vi.fn()
    render(<Harness onValid={onValid} />)
    expect(screen.queryByText('Enter a name.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Enter a name.')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Name'))
    expect(onValid).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await vi.waitFor(() => expect(onValid).toHaveBeenCalledWith({ name: 'Ada', current: false, tags: [] }))
  })

  it('handles checkboxes and list values, and knows when it is dirty', () => {
    let form
    render(<Harness expose={(value) => (form = value)} />)
    expect(state().dirty).toBe(false)

    fireEvent.click(screen.getByLabelText('Current'))
    expect(state().values.current).toBe(true)
    expect(state().dirty).toBe(true)

    fireEvent.click(screen.getByLabelText('Current'))
    expect(state().dirty).toBe(false)

    act(() => form.setValue('tags', ['a']))
    expect(state().values.tags).toEqual(['a'])
    expect(state().dirty).toBe(true)
  })

  it('reset() makes new values the saved baseline', () => {
    let form
    render(<Harness expose={(value) => (form = value)} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } })
    expect(state().dirty).toBe(true)
    act(() => form.reset({ name: 'Ada', current: false, tags: [] }))
    expect(state().dirty).toBe(false)
    expect(form.baseline).toEqual({ name: 'Ada', current: false, tags: [] })
  })

  it('shows server errors on fields, focuses the first, and clears one when its field changes', () => {
    let form
    render(<Harness expose={(value) => (form = value)} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } })
    act(() => form.setServerErrors({ name: 'Taken already.', other: null }))
    expect(screen.getByText('Taken already.')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Name'))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada L' } })
    expect(screen.queryByText('Taken already.')).toBeNull()
  })
})
