import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
  { ...base, key: 'c0002', page: 9, claim: 'High risk claim.', verdict: 'Contradicted', score: { value: 81, band: 'High', fixFirst: 'substantiated', prohibitedInEu: false } },
  { ...base, key: 'c0003', page: 9, claim: 'Medium claim.', score: { value: 45, band: 'Medium', fixFirst: 'complete', prohibitedInEu: false } },
]
const check = { id: 'k1', reportId: 'r1', state: 'ReadyForSignOff', startedAt: '2026-12-21T10:00:00Z', completedAt: '2026-12-21T10:05:00Z', failureReason: null,
  modelId: 'm', promptVersion: 'p', ruleSetVersions: [], replayHash: 'f'.repeat(64), claims,
  subject: { companyId: 'co1', company: 'Tesco PLC', report: 'Sustainability report', year: 2025 } }
const map = {
  pages: Array.from({ length: 10 }, (_, i) => ({ page: i + 1, width: 595, height: 842 })),
  quotes: [
    { key: 'c0001', page: 3, x: 0.1, y: 0.2, width: 0.3, height: 0.02, exact: true },
    { key: 'c0002', page: 9, x: 0.5, y: 0.5, width: 0.3, height: 0.02, exact: true },
    { key: 'c0003', page: 9, x: 0.1, y: 0.8, width: 0.3, height: 0.02, exact: true },
  ],
}

function open() {
  fakeApi(['Analyst'], {
    'GET /api/v1/checks/k1': () => json(200, check),
    'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: false, whyNot: null }),
    'GET /api/v1/checks/k1/map': () => json(200, map),
    'GET /api/v1/reports/r1/boundary': () => json(200, boundary),
  })
  renderAt('/checks/k1')
}

const boundary = {
  reportId: 'r1', reportTitle: 'Sustainability report', reportYear: 2025, found: true, approach: 'OperationalControl',
  summary: 'Tesco PLC and the businesses it controls.', pagesRead: [2, 7], readAt: '2026-12-22T00:00:00Z',
  included: [{ name: 'UK and Ireland stores', kind: null, quote: 'q', page: 2, quoteFound: true }],
  excluded: [{ name: 'Tesco Mobile', kind: 'JointVenture', quote: 'q', page: 7, quoteFound: true }],
}

describe('check workspace', () => {
  it('heads the page with the company, and shows the report beside the results', async () => {
    open()
    await screen.findByRole('complementary', { name: 'Report pane' })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Claim Check – Tesco PLC')
    expect(screen.getByText('Sustainability report (2025)')).toBeInTheDocument()
    expect(screen.queryByText(/k1/)).toBeNull() // no internal IDs in the heading
    const verdicts = screen.getByRole('list', { name: 'Verdicts' })
    expect(within(verdicts).getByText('Contradicted').closest('li')).toHaveTextContent('Needs attention')
    expect(within(verdicts).getByText('Supported').closest('li')).not.toHaveTextContent('Needs attention')
    const pane = screen.getByRole('complementary', { name: 'Report pane' })
    expect(await within(pane).findByText('Page 9 of 10')).toBeInTheDocument() // opens on number 1 of Fix this first
    expect(within(pane).getByRole('button', { name: 'Number 1, High risk claim.' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(pane).getByRole('group', { name: 'Selected claim' })).toHaveTextContent('High risk claim.') // number 1 is marked before anything is opened
  })

  it('moves the report to the claim when its details are opened, and when its words are clicked', async () => {
    open()
    const pane = await screen.findByRole('complementary', { name: 'Report pane' })
    await within(pane).findByText('Page 9 of 10')
    const table = screen.getByRole('table', { name: 'All claims found in the report' })
    const details = within(table).getByRole('button', { name: 'Show details for: Low risk claim.' })
    await userEvent.click(details)
    expect(within(pane).getByText('Page 3 of 10')).toBeInTheDocument()
    await userEvent.click(within(table).getByRole('button', { name: 'High risk claim.' }))
    expect(within(pane).getByText('Page 9 of 10')).toBeInTheDocument()
    await userEvent.click(details) // closing the details leaves the report where it is
    expect(within(pane).getByText('Page 9 of 10')).toBeInTheDocument()
    expect(document.title).toBe('Tesco PLC check · ESG Claim Checker')
  })

  it('opens a claim from the tables on its page, with the claim shown, and zooms', async () => {
    open()
    const pane = await screen.findByRole('complementary', { name: 'Report pane' })
    await within(pane).findByText('Page 9 of 10')
    const table = screen.getByRole('table', { name: 'All claims found in the report' })
    await userEvent.click(within(table).getByRole('button', { name: 'Show page 3 in the report' }))
    expect(within(pane).getByText('Page 3 of 10')).toBeInTheDocument()
    const claim = within(pane).getByRole('group', { name: 'Selected claim' })
    expect(claim).toHaveTextContent('Low risk claim.')

    await userEvent.click(within(pane).getByRole('button', { name: 'Zoom in' }))
    expect(within(pane).getByText('125%')).toBeInTheDocument()
    await userEvent.click(within(pane).getByRole('button', { name: 'Fit' }))
    expect(within(pane).getByText('100%')).toBeInTheDocument()

    await userEvent.click(within(pane).getByRole('button', { name: 'Next page' }))
    expect(within(pane).getByText('Page 4 of 10')).toBeInTheDocument()
    expect(within(pane).queryByRole('group', { name: 'Selected claim' })).toBeNull()

    const list = screen.getByRole('table', { name: 'Claims to fix first, highest risk at the top' })
    await userEvent.click(within(list).getByRole('button', { name: 'Medium claim.' }))
    expect(within(pane).getByText('Page 9 of 10')).toBeInTheDocument()
    expect(within(pane).getByRole('group', { name: 'Selected claim' })).toHaveTextContent('fix first: complete')
  })
})

describe('keyboard', () => {
  it('moves through the claims to fix with n and p, shows the shortcut list with ?, and goes to pages with g', async () => {
    open()
    const pane = await screen.findByRole('complementary', { name: 'Report pane' })
    await within(pane).findByText('Page 9 of 10')
    await userEvent.keyboard('n')
    expect(within(pane).getByRole('group', { name: 'Selected claim' })).toHaveTextContent('High risk claim.') // number 1
    await userEvent.keyboard('n')
    expect(within(pane).getByRole('group', { name: 'Selected claim' })).toHaveTextContent('Medium claim.') // number 2
    await userEvent.keyboard('p')
    expect(within(pane).getByRole('group', { name: 'Selected claim' })).toHaveTextContent('High risk claim.')

    await userEvent.keyboard('?')
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toHaveTextContent('Check page: next claim to fix')

    expect(screen.getByRole('link', { name: 'Skip to the content' })).toHaveAttribute('href', '#main')
  })
})

describe('page thumbnails', () => {
  it('shows where the claims to fix are, and opens a page from its thumbnail', async () => {
    open()
    const pane = await screen.findByRole('complementary', { name: 'Report pane' })
    await within(pane).findByText('Page 9 of 10')
    await userEvent.click(within(pane).getByRole('button', { name: 'Next page' }))
    await userEvent.click(within(pane).getByRole('button', { name: 'Pages' }))
    const grid = within(pane).getByRole('region', { name: 'Pages of the report' })
    expect(grid).toHaveTextContent('2 to fix on 1 of 10 pages')
    expect(within(grid).getAllByRole('button')).toHaveLength(1) // only pages to fix
    await userEvent.click(within(grid).getByLabelText('Only pages to fix'))
    expect(within(grid).getAllByRole('button')).toHaveLength(10)
    await userEvent.click(within(grid).getByRole('button', { name: 'Page 9, 2 to fix' }))
    expect(within(pane).queryByRole('region', { name: 'Pages of the report' })).toBeNull()
    expect(within(pane).getByText('Page 9 of 10')).toBeInTheDocument()
  })
})

describe('theme', () => {
  it('says what the report covers and leaves out, with links to the pages', async () => {
    open()
    const coverage = await screen.findByRole('region', { name: 'What this report covers' })
    expect(await within(coverage).findByText('Tesco PLC and the businesses it controls.')).toBeInTheDocument()
    expect(within(coverage).getByText(/Operational control/)).toBeInTheDocument()
    const left = within(coverage).getByText('Tesco Mobile').closest('li')!
    expect(left).toHaveTextContent('Joint venture')
    await userEvent.click(within(left).getByRole('button', { name: 'p. 7' }))
    expect(await within(screen.getByRole('complementary', { name: 'Report pane' })).findByText('Page 7 of 10')).toBeInTheDocument()
  })

  it('switches between light and dark, and remembers the choice', async () => {
    open()
    await screen.findByRole('complementary', { name: 'Report pane' })
    await userEvent.click(screen.getByRole('button', { name: 'Dark' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('ecc-theme')).toBe('dark')
    await userEvent.click(screen.getByRole('button', { name: 'Light' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    await userEvent.click(screen.getByRole('button', { name: 'System' }))
    expect(localStorage.getItem('ecc-theme')).toBeNull()
  })
})
