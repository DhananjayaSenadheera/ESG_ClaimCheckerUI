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
    page: 12, quote: 'We cut Scope 1 and 2 emissions by 68%.', claim: 'Tesco says it cut operational emissions by 68%.', claimType: 'Achievement',
    factLabel: 'Observed', verdict: 'Supported', reason: 'Evidence supports the claim as worded.',
    evidence: [{ page: 13, quote: 'Scope 1 and 2 emissions are 68% below 2015/16.', relation: 'Supports', reason: 'Same measure: the claim says 68% and the evidence says 68%.' }],
    rules: rules(),
  },
  {
    page: 7, quote: 'Net zero across our value chain by 2050.', claim: 'Tesco aims for net zero by 2050.', claimType: 'Target',
    factLabel: 'Observed', verdict: 'InsufficientEvidence', reason: 'No related evidence was found in the sources checked.',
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

describe('check results', () => {
  it('lists every claim with its page, type, verdict and counts', async () => {
    renderCheck()
    const table = within(await screen.findByRole('region', { name: 'Claims' })).getByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Tesco says it cut operational emissions by 68%.')
    expect(rows[0]).toHaveTextContent('p. 12 · Achievement · Observed')
    expect(within(rows[0]).getByText('Supported')).toHaveClass('pill')
    expect(within(rows[1]).getByText('Not enough evidence')).toBeInTheDocument()
  })

  it('filters by verdict and disables verdicts no claim has', async () => {
    renderCheck()
    const tabs = await screen.findByRole('tablist', { name: 'Filter by verdict' })
    expect(within(tabs).getByRole('tab', { name: /Contradicted 0/ })).toBeDisabled()
    await userEvent.click(within(tabs).getByRole('tab', { name: /Not enough evidence 1/ }))
    const table = within(screen.getByRole('region', { name: 'Claims' })).getByRole('table')
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(1)
    expect(table).toHaveTextContent('net zero by 2050')
    expect(within(tabs).getByRole('tab', { name: /Not enough evidence/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('opens a claim to its quote, source page, evidence and rule tests', async () => {
    renderCheck()
    const toggle = await screen.findByRole('button', { name: 'Tesco says it cut operational emissions by 68%.' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    expect(screen.getByText('“We cut Scope 1 and 2 emissions by 68%.”')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open page 12 of the report' })).toHaveAttribute('href', '/api/v1/reports/r1/file#page=12')
    expect(screen.getByRole('link', { name: 'Page 13' })).toHaveAttribute('href', '/api/v1/reports/r1/file#page=13')
    expect(screen.getByText(/the claim says 68% and the evidence says 68%/)).toBeInTheDocument()
    expect(screen.getByText('GCC-1 reason')).toBeInTheDocument()

    await userEvent.click(toggle)
    expect(screen.queryByText('GCC-1 reason')).not.toBeInTheDocument()
  })

  it('says so when a claim has no evidence and shows the failed rule', async () => {
    renderCheck()
    await userEvent.click(await screen.findByRole('button', { name: 'Tesco aims for net zero by 2050.' }))
    expect(screen.getByText('No evidence linked to this claim in the sources checked.')).toBeInTheDocument()
    const emp3 = screen.getByText('EMP-3').closest('tr')!
    expect(within(emp3).getByText('Failed')).toHaveClass('o-Failed')
  })
})
