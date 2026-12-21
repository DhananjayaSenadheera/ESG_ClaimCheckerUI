import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { SessionProvider } from './auth/SessionProvider'

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

const rules = (failed: string[] = []) =>
  ['GCC-1', 'EMP-3'].map((code) => ({ ruleCode: code, outcome: failed.includes(code) ? 'Failed' : 'Met', reason: `${code} reason` }))

const claims = [
  {
    key: 'c0001', explanationCheck: null, page: 12, quote: 'We cut Scope 1 and 2 emissions by 68%.', claim: 'Tesco says it cut operational emissions by 68%.', claimType: 'Achievement',
    factLabel: 'Observed', verdict: 'Supported', reason: 'Evidence supports the claim as worded.',
    explanation: 'The report says operational emissions fell 68%, and its emissions table shows the same figure.',
    evidence: [{ page: 13, quote: 'Scope 1 and 2 emissions are 68% below 2015/16.', relation: 'Supports', reason: 'Same measure: the claim says 68% and the evidence says 68%.' }],
    rules: rules(),
  },
  {
    key: 'c0002', explanationCheck: null, page: 7, quote: 'Net zero across our value chain by 2050.', claim: 'Tesco aims for net zero by 2050.', claimType: 'Target',
    factLabel: 'Observed', verdict: 'InsufficientEvidence', reason: 'No related evidence was found in the sources checked.', explanation: null,
    evidence: [], rules: rules(['EMP-3']),
  },
]

function renderCheck() {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === '/health') return new Response('Healthy')
    if (url === '/api/v1/me') return json(200, { email: 'v@example.test', roles: ['Viewer'] })
    if (url === '/api/v1/checks/k1') {
      return json(200, {
        id: 'k1', reportId: 'r1', state: 'ReadyForSignOff', startedAt: '2026-12-20T20:00:00Z', completedAt: '2026-12-20T20:05:00Z',
        failureReason: null, modelId: 'm', promptVersion: 'p', ruleSetVersions: [], replayHash: 'f'.repeat(64), claims,
      })
    }
    throw new Error(`Unexpected request ${url}`)
  }))
  return render(<MemoryRouter initialEntries={['/checks/k1']}><SessionProvider><App /></SessionProvider></MemoryRouter>)
}

const bodyRows = (table: HTMLElement) => within(table.querySelector('tbody')!).getAllByRole('row')

describe('check results', () => {
  it('lists every claim with its page, type, verdict, explanation and counts', async () => {
    renderCheck()
    const table = await screen.findByRole('table', { name: 'All claims found in the report' })
    const rows = bodyRows(table)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Tesco aims for net zero by 2050.') // sorted by page
    expect(rows[1]).toHaveTextContent('Tesco says it cut operational emissions by 68%.')
    expect(within(rows[1]).getByRole('button', { name: 'Show page 12 in the report' })).toBeInTheDocument()
    expect(within(rows[1]).getByText('Supported')).toHaveClass('pill')
    expect(within(rows[0]).getByText('Not enough evidence')).toBeInTheDocument()
  })

  it('filters from the column headers and sorts by clicking one', async () => {
    renderCheck()
    const table = await screen.findByRole('table', { name: 'All claims found in the report' })
    const verdict = within(table).getByRole('combobox', { name: 'Filter Verdict' })
    await userEvent.click(verdict)
    const list = screen.getByRole('listbox', { name: 'Filter Verdict' })
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['All', 'Not enough evidence', 'Supported'])
    await userEvent.click(within(list).getByRole('option', { name: 'Not enough evidence' }))
    expect(verdict).toHaveTextContent('Not enough evidence')
    expect(bodyRows(table)).toHaveLength(1)
    expect(screen.getByText('Showing 1 of 2')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(bodyRows(table)).toHaveLength(2)

    await userEvent.type(within(table).getByRole('searchbox', { name: 'Filter Claim' }), 'scope 1')
    expect(bodyRows(table)).toHaveLength(1) // the quote is searched too
    await userEvent.clear(within(table).getByRole('searchbox', { name: 'Filter Claim' }))

    await userEvent.click(within(table).getByRole('button', { name: /Page/ })) // already sorted up by page: now down
    expect(within(table).getByRole('columnheader', { name: /Page/ })).toHaveAttribute('aria-sort', 'descending')
    expect(bodyRows(table)[0]).toHaveTextContent('68%')
  })

  it('opens a claim to its quote, explanation, source page, evidence and rule tests', async () => {
    renderCheck()
    const toggle = await screen.findByRole('button', { name: 'Show details for: Tesco says it cut operational emissions by 68%.' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    expect(screen.getByText('“We cut Scope 1 and 2 emissions by 68%.”')).toBeInTheDocument()
    expect(screen.getByText('Summary.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Show page 12 in the report' }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Page 13' })).toBeInTheDocument() // opens page 13 in the report pane
    expect(screen.getByText(/the claim says 68% and the evidence says 68%/)).toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'How this claim did on each rule' })).getByText('GCC-1 reason')).toBeInTheDocument()

    await userEvent.click(toggle)
    expect(screen.queryByText('GCC-1 reason')).not.toBeInTheDocument()
  })

  it('says so when a claim has no evidence or explanation, with failed rules first', async () => {
    renderCheck()
    await userEvent.click(await screen.findByRole('button', { name: 'Show details for: Tesco aims for net zero by 2050.' }))
    expect(screen.getByText('No evidence linked to this claim in the sources checked.')).toBeInTheDocument()
    expect(screen.getByText('No summary for this claim yet.')).toBeInTheDocument()
    const rules = bodyRows(screen.getByRole('table', { name: 'How this claim did on each rule' }))
    expect(within(rules[0]).getByText('Failed')).toHaveClass('o-Failed')
    expect(rules[0]).toHaveTextContent('EMP-3')
  })

  it('switches to compact rows', async () => {
    renderCheck()
    const table = await screen.findByRole('table', { name: 'All claims found in the report' })
    await userEvent.click(screen.getByRole('button', { name: 'Compact rows' }))
    expect(table).toHaveClass('compact')
    expect(screen.getByRole('button', { name: 'Comfortable rows' })).toHaveAttribute('aria-pressed', 'true')
  })
})
