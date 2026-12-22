import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { ClaimResult } from './api/checks'
import { compareClaims } from './api/compare'
import { SessionProvider } from './auth/SessionProvider'

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function fakeApi(routes: Record<string, () => Response>) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/health') return new Response('Healthy')
    const key = `${init?.method ?? 'GET'} ${url}`
    if (key === 'GET /api/v1/me') return json(200, { email: 'me@example.test', roles: ['Analyst'] })
    const h = routes[key]
    if (!h) throw new Error(`Unexpected request ${key}`)
    return h()
  }))
}
afterEach(() => vi.unstubAllGlobals())

const base = { quote: '', claimType: 'Target', factLabel: 'Observed', reason: 'r', explanation: null, explanationCheck: null, evidence: [], rules: [] }
const claim = (key: string, page: number, text: string, verdict: string, score: number | null): ClaimResult =>
  ({ ...base, key, page, claim: text, verdict, score: score === null ? null : { value: score, band: (score >= 60 ? 'High' : score >= 30 ? 'Medium' : 'Low') as 'High' | 'Medium' | 'Low', fixFirst: null, prohibitedInEu: false } })

const earlier = [
  claim('a1', 3, 'Tesco will reach net zero across its operations by 2035.', 'InsufficientEvidence', 39),
  claim('a2', 7, 'All packaging will be recyclable by 2025.', 'PartlySupported', 30),
  claim('a3', 9, 'Tesco sells only sustainable palm oil.', 'Supported', 10),
]
const later = [
  claim('b1', 4, 'Tesco will reach net zero across its own operations by 2035.', 'PartlySupported', 35),
  claim('b2', 8, 'All packaging will be recyclable by 2025.', 'PartlySupported', 22),
  claim('b3', 12, 'Tesco cut food waste by half.', 'Contradicted', 55),
]

describe('compare checks', () => {
  it('pairs claims by their wording and says what changed', () => {
    const changes = compareClaims(earlier, later)
    const by = (k: string) => changes.find((c) => c.b?.key === k || (!c.b && c.a?.key === k))!.kind
    expect(by('b1')).toBe('Verdict changed')
    expect(by('b2')).toBe('Score changed')
    expect(by('b3')).toBe('New')
    expect(by('a3')).toBe('Dropped')
  })

  it('does not call a score that only one check has a change', () => {
    const [x] = compareClaims([claim('a', 1, 'We cut waste by half.', 'Supported', null)], [claim('b', 1, 'We cut waste by half.', 'Supported', 20)])
    expect(x.kind).toBe('Same')
  })

  it('says when a check has no scores instead of comparing bands with zero', async () => {
    const view = (id: string, claims: unknown[]) => ({ id, reportId: 'r', state: 'SignedOff', startedAt: '2026-12-21T10:00:00Z', completedAt: null, failureReason: null,
      modelId: 'm', promptVersion: 'p', ruleSetVersions: [], replayHash: 'f', claims, subject: null })
    fakeApi({
      'GET /api/v1/companies': () => json(200, []),
      'GET /api/v1/companies/c1/checks': () => json(200, []),
      'GET /api/v1/checks/k1': () => json(200, view('k1', [claim('a', 1, 'We cut waste by half.', 'Supported', null)])),
      'GET /api/v1/checks/k2': () => json(200, view('k2', [claim('b', 1, 'We cut waste by half.', 'Supported', 45)])),
    })
    render(<MemoryRouter initialEntries={['/compare?company=c1&a=k1&b=k2']}><SessionProvider><App /></SessionProvider></MemoryRouter>)
    expect(await screen.findByText(/The earlier check has no scores/)).toBeInTheDocument()
    const row = screen.getByRole('rowheader', { name: 'Risk band: Medium' }).closest('tr')!
    expect(within(row).getAllByRole('cell').map((c) => c.textContent)).toEqual(['—', '1', '—'])
  })

  it('shows two checks of a company side by side', async () => {
    const view = (id: string, claims: unknown[], year: number) => ({ id, reportId: `r-${id}`, state: 'SignedOff', startedAt: '2026-12-21T10:00:00Z', completedAt: null, failureReason: null,
      modelId: 'm', promptVersion: 'p', ruleSetVersions: [], replayHash: 'f', claims, subject: { companyId: 'c1', company: 'Tesco PLC', report: 'Sustainability report', year } })
    fakeApi({
      'GET /api/v1/companies': () => json(200, [{ id: 'c1', name: 'Tesco PLC', sector: null, country: null, reports: 2 }]),
      'GET /api/v1/companies/c1/checks': () => json(200, [
        { checkId: 'k2', reportId: 'r2', report: 'Sustainability report', year: 2026, state: 'SignedOff', startedAt: '2026-12-21T10:00:00Z', claims: 3 },
        { checkId: 'k1', reportId: 'r1', report: 'Sustainability report', year: 2025, state: 'SignedOff', startedAt: '2025-12-21T10:00:00Z', claims: 3 },
      ]),
      'GET /api/v1/checks/k1': () => json(200, view('k1', earlier, 2025)),
      'GET /api/v1/checks/k2': () => json(200, view('k2', later, 2026)),
    })
    render(<MemoryRouter initialEntries={['/compare?company=c1']}><SessionProvider><App /></SessionProvider></MemoryRouter>)
    const kinds = await screen.findByRole('list', { name: 'What changed' })
    expect(within(kinds).getByText('Verdict changed').closest('li')).toHaveTextContent('1')
    expect(within(kinds).getByText('New').closest('li')).toHaveTextContent('1')
    expect(screen.getByRole('region', { name: 'Earlier check' })).toHaveTextContent('Sustainability report (2025)')
    expect(screen.getByRole('region', { name: 'Later check' })).toHaveTextContent('Sustainability report (2026)')
    const contradicted = screen.getByRole('row', { name: /^Contradicted/ })
    expect(contradicted).toHaveTextContent('+1')
    const table = screen.getByRole('table', { name: 'How each claim changed' })
    expect(within(table).getAllByRole('row')[2]).toHaveTextContent('Verdict changed') // changed verdicts first
  })
})
