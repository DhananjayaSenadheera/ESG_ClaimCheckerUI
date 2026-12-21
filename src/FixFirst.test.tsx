import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { SessionProvider } from './auth/SessionProvider'

type Handler = (init?: RequestInit) => Response | Promise<Response>
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function fakeApi(roles: string[], routes: Record<string, Handler>) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/health') return new Response('Healthy')
    const key = `${init?.method ?? 'GET'} ${url}`
    if (key === 'GET /api/v1/me') return json(200, { email: 'me@example.test', roles })
    if (key === 'GET /api/v1/companies') return json(200, [])
    const h = routes[key]
    if (!h) throw new Error(`Unexpected request ${key}`)
    return h(init)
  }))
}

const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>)
afterEach(() => vi.unstubAllGlobals())

const base = { quote: 'q', claimType: 'Achievement', factLabel: 'Observed', verdict: 'PartlySupported', reason: 'r', explanation: null, explanationCheck: null, evidence: [], rules: [] }
const claims = [
  { ...base, key: 'c0001', page: 3, claim: 'Low risk claim.', score: { value: 12, band: 'Low', fixFirst: null, prohibitedInEu: false } },
  { ...base, key: 'c0002', page: 9, claim: 'High risk claim.', score: { value: 81, band: 'High', fixFirst: 'substantiated', prohibitedInEu: false } },
  { ...base, key: 'c0003', page: 7, claim: 'Prohibited claim.', score: { value: 40, band: 'Medium', fixFirst: 'clear', prohibitedInEu: true } },
  { ...base, key: 'c0004', page: 5, claim: 'Medium claim.', score: { value: 45, band: 'Medium', fixFirst: 'complete', prohibitedInEu: false } },
]
const check = (scored: boolean) => ({
  id: 'k1', reportId: 'r1', state: 'ReadyForSignOff', startedAt: '2026-12-21T10:00:00Z', completedAt: '2026-12-21T10:05:00Z', failureReason: null,
  modelId: 'm', promptVersion: 'p', ruleSetVersions: [], replayHash: 'f'.repeat(64),
  claims: scored ? claims : claims.map((c) => ({ ...c, score: null })),
})

describe('fix this first', () => {
  it('ranks EU-prohibited claims first, then by score, and leaves low-band claims off', async () => {
    fakeApi(['Analyst'], {
      'GET /api/v1/checks/k1': () => json(200, check(true)),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: false, whyNot: null }),
    })
    renderAt('/checks/k1')
    const list = await screen.findByRole('table', { name: 'Claims to fix first, highest risk at the top' })
    const rows = within(list).getAllByRole('row').slice(1).map((r) => r.textContent)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('Prohibited claim.')
    expect(rows[0]).toContain('EU: prohibited')
    expect(rows[1]).toContain('High risk claim.')
    expect(rows[1]).toContain('Fix first: substantiated')
    expect(rows[2]).toContain('Medium claim.')
    expect(within(list).getAllByRole('button', { name: 'Show page 9 in the report' }).length).toBeGreaterThan(0)
    const table = screen.getByRole('table', { name: 'All claims found in the report' })
    expect(within(table).getByText('81')).toBeInTheDocument()
  })

  it('shows nothing about scores for a check without them', async () => {
    fakeApi(['Analyst'], {
      'GET /api/v1/checks/k1': () => json(200, check(false)),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: false, whyNot: null }),
    })
    renderAt('/checks/k1')
    await screen.findByRole('table', { name: 'All claims found in the report' })
    expect(screen.queryByRole('table', { name: 'Claims to fix first, highest risk at the top' })).toBeNull()
    expect(screen.queryByRole('columnheader', { name: /Score/ })).toBeNull()
  })
})
