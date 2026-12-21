import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
// pdf.js needs a real browser; the map is tested with the drawing stubbed out.
vi.mock('./pdf', () => ({ loadPdf: vi.fn(async () => ({})), renderPage: vi.fn(async () => undefined) }))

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
  { ...base, key: 'c0002', page: 9, claim: 'High risk claim.', quote: 'We are the greenest grocer.', score: { value: 81, band: 'High', fixFirst: 'substantiated', prohibitedInEu: false } },
  { ...base, key: 'c0003', page: 9, claim: 'Medium claim.', score: { value: 45, band: 'Medium', fixFirst: 'complete', prohibitedInEu: false } },
]
const check = { id: 'k1', reportId: 'r1', state: 'ReadyForSignOff', startedAt: '2026-12-21T10:00:00Z', completedAt: '2026-12-21T10:05:00Z', failureReason: null,
  modelId: 'm', promptVersion: 'p', ruleSetVersions: [], replayHash: 'f'.repeat(64), claims }
const map = {
  pages: [3, 9].map((n) => ({ page: n, width: 595, height: 842 })).concat([{ page: 1, width: 595, height: 842 }]).sort((a, b) => a.page - b.page),
  quotes: [
    { key: 'c0001', page: 3, x: 0.1, y: 0.2, width: 0.3, height: 0.02, exact: true },
    { key: 'c0002', page: 9, x: 0.5, y: 0.5, width: 0.3, height: 0.02, exact: true },
    { key: 'c0003', page: 9, x: 0.1, y: 0.8, width: 0.3, height: 0.02, exact: true },
  ],
}

describe('report map', () => {
  it('puts numbered pins on the pages that need fixing, matching the Fix this first list', async () => {
    fakeApi(['Analyst'], {
      'GET /api/v1/checks/k1': () => json(200, check),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: false, whyNot: null }),
      'GET /api/v1/checks/k1/map': () => json(200, map),
    })
    renderAt('/checks/k1')
    await screen.findByLabelText('Pages')
    const region = screen.getByRole('region', { name: 'Report map' })
    expect(region).toHaveTextContent('2 to fix on 1 page · most on page 9 (2)')
    const pages = within(region).getByLabelText('Pages')
    expect(within(pages).getByText('Page 9')).toBeInTheDocument()
    expect(within(pages).queryByText('Page 3')).toBeNull() // only low-band claims there
    expect(within(pages).getByRole('button', { name: 'Number 1, page 9: High risk claim.' })).toHaveTextContent('1')

    const detail = within(region).getByRole('complementary', { name: 'Selected claim' })
    expect(detail).toHaveTextContent('High risk claim.') // number 1 is shown first
    await userEvent.click(within(pages).getByRole('button', { name: 'Number 2, page 9: Medium claim.' }))
    expect(detail).toHaveTextContent('Medium claim.')
    expect(detail).toHaveTextContent('fix first: complete')

    await userEvent.click(within(region).getByLabelText('Show every page'))
    expect(within(pages).getByText('Page 3')).toBeInTheDocument()
    expect(within(pages).getByText('Page 1')).toBeInTheDocument()
    expect(within(pages).getByRole('button', { name: 'page 3: Low risk claim.' })).toBeInTheDocument()
  })

  it('is not shown for a check without scores', async () => {
    fakeApi(['Analyst'], {
      'GET /api/v1/checks/k1': () => json(200, { ...check, claims: claims.map((c) => ({ ...c, score: null })) }),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: false, whyNot: null }),
    })
    renderAt('/checks/k1')
    await screen.findByRole('table', { name: 'Claims' })
    expect(screen.queryByRole('region', { name: 'Report map' })).toBeNull()
  })
})
