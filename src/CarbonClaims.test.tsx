import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { CheckView, ClaimResult } from './api/checks'
import { claimTypeLabel } from './api/checks'
import { CarbonClaims } from './pages/CarbonClaims'

const base = { quote: 'q', claimType: 'Target', factLabel: 'Observed', verdict: 'PartlySupported', reason: 'r', explanation: null, explanationCheck: null, evidence: [] }
const tests = (...outcomes: string[]) => outcomes.map((outcome, i) => ({ ruleCode: `CFP-${i + 1}`, outcome, reason: `reason ${i + 1}` }))
const claims: ClaimResult[] = [
  { ...base, key: 'c1', page: 2, claim: 'Food waste halved.', rules: [] },
  { ...base, key: 'c2', page: 3, claim: 'Scope 1 emissions cut by 40% since 2019.', carbon: true, rules: tests('Met', 'Met', 'Met', 'Met') },
  { ...base, key: 'c3', page: 9, claim: 'Net zero by 2050.', carbon: true, rules: tests('Met', 'Failed', 'Met', 'NotTestable') },
]
const show = (c: ClaimResult[]) =>
  render(<MemoryRouter><CarbonClaims check={{ id: 'k', reportId: 'r', claims: c } as unknown as CheckView} /></MemoryRouter>)

describe('carbon footprint claims', () => {
  it('lists only carbon claims, failures first, with the tests each one failed', () => {
    show(claims)
    const table = screen.getByRole('table', { name: 'Claims about emissions and the carbon tests they failed' })
    const rows = within(table.querySelector('tbody')!).getAllByRole('row')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Net zero by 2050.')
    expect(within(rows[0]).getByText('Scope')).toHaveClass('o-Failed')
    expect(within(rows[0]).queryByText('Offsets')).toBeNull() // not testable is not a failure
    expect(within(rows[1]).getByText('None')).toBeInTheDocument()
    expect(rows[1]).toHaveTextContent('Scope 1 emissions cut by 40% since 2019.')
    expect(screen.getByText(/1 of 2 claims about emissions failed at least one carbon test/)).toBeInTheDocument()
  })

  it('opens a claim to the reason for each test, failures first', async () => {
    show(claims)
    await userEvent.click(screen.getByRole('button', { name: 'Show the carbon tests for: Net zero by 2050.' }))
    const why = screen.getByRole('table', { name: 'Why this claim passed or failed each carbon test' })
    expect(within(why.querySelector('tbody')!).getAllByRole('row')[0]).toHaveTextContent('reason 2')
  })

  it('shows nothing for a check made before the carbon tests', () => {
    const { container } = show([claims[0]])
    expect(container).toBeEmptyDOMElement()
  })

  it('names carbon claims as a type of their own', () => {
    expect(claimTypeLabel(claims[0])).toBe('Target')
    expect(claimTypeLabel(claims[2])).toBe('Carbon: Target')
  })
})
