import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import CheckboxField from './CheckboxField'
import CheckboxGroup from './CheckboxGroup'
import ConfirmInline from './ConfirmInline'
import FormField from './FormField'
import TagListField from './TagListField'

describe('FormField', () => {
  it('renders a select with options, hint and error linked for screen readers', () => {
    render(
      <FormField id="currency" label="Currency" as="select" hint="Pick one." error="Choose a currency." value="INR" onChange={() => {}}>
        <option value="INR">INR</option>
        <option value="USD">USD</option>
      </FormField>,
    )
    const select = screen.getByLabelText('Currency')
    expect(select.tagName).toBe('SELECT')
    expect(within(select).getAllByRole('option')).toHaveLength(2)
    expect(select.getAttribute('aria-describedby')).toBe('currency-hint currency-error')
    expect(select.getAttribute('aria-invalid')).toBe('true')
  })

  it('renders a textarea and marks required fields', () => {
    render(<FormField id="summary" label="Summary" as="textarea" required value="" onChange={() => {}} />)
    const textarea = screen.getByLabelText(/^Summary/)
    expect(textarea.tagName).toBe('TEXTAREA')
    expect(textarea.getAttribute('aria-required')).toBe('true')
  })

  it('still renders a plain input by default (Phase 4 pages)', () => {
    render(<FormField id="email" label="Email address" type="email" value="" onChange={() => {}} />)
    const input = screen.getByLabelText('Email address')
    expect(input.tagName).toBe('INPUT')
    expect(input.getAttribute('aria-required')).toBeNull()
  })
})

describe('CheckboxField', () => {
  it('is a labelled checkbox with a hint', () => {
    const onChange = vi.fn()
    render(<CheckboxField id="is_current" label="I currently work here" hint="No end date." checked={false} onChange={onChange} />)
    const box = screen.getByLabelText('I currently work here')
    expect(box.getAttribute('aria-describedby')).toBe('is_current-hint')
    fireEvent.click(box)
    expect(onChange).toHaveBeenCalled()
  })
})

const MODES = [
  { value: 'onsite', label: 'On-site' },
  { value: 'remote', label: 'Remote' },
  { value: 'hybrid', label: 'Hybrid' },
]

function GroupHarness() {
  const [value, setValue] = useState(['hybrid'])
  return (
    <>
      <CheckboxGroup id="mode" legend="Work mode" options={MODES} value={value} onChange={setValue} />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  )
}

describe('CheckboxGroup', () => {
  it('toggles values and keeps the options order', () => {
    render(<GroupHarness />)
    const group = screen.getByRole('group', { name: 'Work mode' })
    fireEvent.click(within(group).getByLabelText('Remote'))
    expect(screen.getByTestId('value').textContent).toBe('["remote","hybrid"]')
    fireEvent.click(within(group).getByLabelText('Hybrid'))
    expect(screen.getByTestId('value').textContent).toBe('["remote"]')
  })
})

function TagHarness({ initial = [] }) {
  const [items, setItems] = useState(initial)
  const [draft, setDraft] = useState('')
  return (
    <form onSubmit={(event) => event.preventDefault()} data-testid="form">
      <TagListField
        id="roles"
        label="Preferred roles"
        noun="role"
        items={items}
        onItemsChange={setItems}
        draft={draft}
        onDraftChange={setDraft}
      />
    </form>
  )
}

describe('TagListField', () => {
  it('adds with Enter or the Add button, without submitting the form', () => {
    const submit = vi.fn((event) => event.preventDefault())
    render(<TagHarness />)
    screen.getByTestId('form').addEventListener('submit', submit)
    const input = screen.getByLabelText('Preferred roles')
    fireEvent.change(input, { target: { value: 'Data Analyst' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    fireEvent.change(input, { target: { value: ' Engineer ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add role' }))
    const list = screen.getByRole('list', { name: 'Preferred roles added' })
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Data Analyst', 'Engineer'])
    expect(input.value).toBe('')
    expect(screen.getByText(/2 of 20 added/)).toBeTruthy()
    expect(submit).not.toHaveBeenCalled()
  })

  it('refuses empty, duplicate and over-long items, and more than 20', () => {
    render(<TagHarness initial={['Data Analyst']} />)
    const input = screen.getByLabelText('Preferred roles')
    fireEvent.click(screen.getByRole('button', { name: 'Add role' }))
    expect(screen.getByText('Type a role first.')).toBeTruthy()
    fireEvent.change(input, { target: { value: 'data analyst' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText('Already in the list.')).toBeTruthy()
    expect(input.getAttribute('aria-invalid')).toBe('true')
    fireEvent.change(input, { target: { value: 'x'.repeat(101) } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText('Use at most 100 characters.')).toBeTruthy()
  })

  it('stops at 20 items', () => {
    render(<TagHarness initial={Array.from({ length: 20 }, (_, index) => `Role ${index}`)} />)
    fireEvent.change(screen.getByLabelText('Preferred roles'), { target: { value: 'One more' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add role' }))
    expect(screen.getByText('You can add up to 20.')).toBeTruthy()
  })

  it('removes an item with its Remove button', () => {
    render(<TagHarness initial={['Analyst', 'Engineer']} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Analyst' }))
    const list = screen.getByRole('list', { name: 'Preferred roles added' })
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Engineer'])
    expect(document.activeElement).toBe(screen.getByLabelText('Preferred roles'))
  })
})

describe('ConfirmInline', () => {
  it('focuses Cancel and reports the choice', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(<ConfirmInline question="Delete Python?" onConfirm={onConfirm} onCancel={onCancel} />)
    const group = screen.getByRole('group', { name: 'Delete Python?' })
    expect(document.activeElement).toBe(within(group).getByRole('button', { name: 'Cancel' }))
    fireEvent.click(within(group).getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    fireEvent.click(within(group).getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
