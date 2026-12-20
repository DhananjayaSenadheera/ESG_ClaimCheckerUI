import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { Select } from './components/Select'

function Harness() {
  const [v, setV] = useState('')
  return (
    <>
      <Select ariaLabel="Fruit" value={v} onChange={setV} placeholder="Pick a fruit"
        options={[{ value: 'a', label: 'Apple' }, { value: 'b', label: 'Banana' }, { value: 'c', label: 'Cherry' }]} />
      <p data-testid="value">{v}</p>
    </>
  )
}

describe('Select', () => {
  it('shows the placeholder, opens a list styled by the app and picks with the mouse', async () => {
    render(<Harness />)
    const box = screen.getByRole('combobox', { name: 'Fruit' })
    expect(box).toHaveTextContent('Pick a fruit')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    await userEvent.click(box)
    expect(box).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(screen.getByRole('option', { name: 'Banana' }))
    expect(screen.getByTestId('value')).toHaveTextContent('b')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(box).toHaveTextContent('Banana')
  })

  it('works with the keyboard: arrows, Enter, Escape and typing a letter', async () => {
    render(<Harness />)
    const box = screen.getByRole('combobox', { name: 'Fruit' })
    box.focus()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(screen.getByTestId('value')).toHaveTextContent('b')
    await userEvent.keyboard('{ArrowDown}c{Enter}')
    expect(screen.getByTestId('value')).toHaveTextContent('c')
    await userEvent.keyboard('{ArrowDown}{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByTestId('value')).toHaveTextContent('c')
  })

  it('closes when clicking elsewhere', async () => {
    render(<><Harness /><button type="button">Elsewhere</button></>)
    await userEvent.click(screen.getByRole('combobox', { name: 'Fruit' }))
    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
