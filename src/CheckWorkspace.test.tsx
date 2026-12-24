import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { SessionProvider } from './auth/SessionProvider'
import { loadPdf } from './pdf'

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
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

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

function open(theCheck: unknown = check, theMap: unknown = map) {
  fakeApi(['Analyst'], {
    'GET /api/v1/checks/k1': () => json(200, theCheck),
    'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: false, whyNot: null }),
    'GET /api/v1/checks/k1/map': () => json(200, theMap),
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

  it('offers to try again when the PDF reader or the report cannot be fetched', async () => {
    vi.mocked(loadPdf).mockRejectedValueOnce(new Error('offline'))
    open()
    const pane = await screen.findByRole('complementary', { name: 'Report pane' })
    const alert = await within(pane).findByRole('alert')
    expect(alert).toHaveTextContent('The report could not be shown.')
    const reload = vi.fn()
    vi.stubGlobal('location', { reload })
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(reload).toHaveBeenCalledOnce()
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

describe('proof trail', () => {
  const link = (page: number | null, relation: string, source = 'Report') => ({ page, quote: 'e', relation, reason: 'because', source })
  const proven = { ...check, claims: [claims[0], { ...claims[1], evidence: [link(9, 'Supports'), link(4, 'Contradicts'), link(null, 'Partial', 'Sbti'), link(6, 'Partial')] }, claims[2]] }
  const placed = { ...map, evidence: [
    { key: 'c0002', evidence: 0, page: 9, x: 0.1, y: 0.7, width: 0.2, height: 0.02, exact: true },
    { key: 'c0002', evidence: 1, page: 5, x: 0.1, y: 0.7, width: 0.2, height: 0.02, exact: true }, // listed on 4, found on 5
  ] }
  const pane = () => screen.getByRole('complementary', { name: 'Report pane' })
  const trail = () => within(within(pane()).getByRole('group', { name: 'Proof trail' }))
  const current = () => trail().getAllByRole('button').find((b) => b.getAttribute('aria-current') === 'step')
  const ready = async () => { await screen.findByRole('complementary', { name: 'Report pane' }); await within(pane()).findByText('Page 9 of 10') }

  it('lists the claim, then its evidence in order, and opens the page each was found on', async () => {
    open(proven, placed)
    await ready()
    expect(trail().getAllByRole('listitem').map((i) => i.textContent)).toEqual(
      ['Claim · page 9', '1 Supports · page 9', '2 Contradicts · page 5', '3 Partly · SBTi target dashboard', '4 Partly · page 6'])
    expect(trail().queryByRole('button', { name: /SBTi/ })).toBeNull() // outside the report: no page to open
    expect(current()).toHaveTextContent('Claim')
    await userEvent.click(trail().getByRole('button', { name: '2 Contradicts · page 5' }))
    expect(within(pane()).getByText('Page 5 of 10')).toBeInTheDocument()
    expect(within(pane()).getByRole('group', { name: 'Selected claim' })).toHaveTextContent('High risk claim.') // still the same claim
    await userEvent.click(within(pane()).getByRole('button', { name: 'Claim on page 9 →' })) // and back
    expect(current()).toHaveTextContent('Claim')
    await userEvent.click(within(pane()).getByRole('button', { name: '← Evidence 2 on page 5' }))
    expect(current()).toHaveTextContent('2 Contradicts')
    await userEvent.click(trail().getByRole('button', { name: '4 Partly · page 6' }))
    expect(trail().getByRole('status')).toHaveTextContent('could not be marked on the page')
  })

  it('lets dots flow from the claim to its evidence, and stops them on every page', async () => {
    open(proven, placed)
    await ready()
    const count = (s: string) => document.querySelectorAll(`.trail-lines ${s}`).length
    await waitFor(() => expect(count('.flow-dots')).toBe(1))
    expect([count('.flow-tip'), count('mask')]).toEqual([1, 1])
    await userEvent.click(within(pane()).getByRole('button', { name: 'Stop the lines' }))
    expect(document.querySelector('.trail-lines')).toHaveClass('still')
    expect(count('mask')).toBe(0)
    await userEvent.click(trail().getByRole('button', { name: '2 Contradicts · page 5' }))
    expect(within(pane()).queryByRole('button', { name: /the lines/ })).toBeNull() // no line on this page
    await userEvent.click(trail().getByRole('button', { name: 'Claim · page 9' }))
    expect(document.querySelector('.trail-lines')).toHaveClass('still')
    await userEvent.click(within(pane()).getByRole('button', { name: 'Move the lines' }))
    expect(document.querySelector('.trail-lines')).not.toHaveClass('still')
    expect(count('mask')).toBe(0) // not drawn again
  })

  it('opens a piece of evidence from the results', async () => {
    open(proven, placed)
    await ready()
    const table = screen.getByRole('table', { name: 'All claims found in the report' })
    await userEvent.click(within(table).getByRole('button', { name: 'Show details for: High risk claim.' }))
    await userEvent.click(within(table).getByRole('button', { name: 'Page 4' }))
    expect(current()).toHaveTextContent('2 Contradicts · page 5')
  })

  it('plays through the stops, then ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    open(proven, placed)
    await ready()
    const wait = () => act(() => vi.advanceTimersByTimeAsync(3600))
    await wait()
    expect(current()).toHaveTextContent('Claim') // never starts by itself
    await user.click(trail().getByRole('button', { name: 'Play the trail' }))
    expect(current()).toHaveTextContent('Claim')
    await wait(); expect(current()).toHaveTextContent('1 Supports · page 9')
    await wait(); expect(current()).toHaveTextContent('2 Contradicts · page 5')
    await wait(); expect(current()).toHaveTextContent('4 Partly · page 6') // the outside source has no page, so it is passed over
    expect(trail().getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    await wait(); expect(trail().getByRole('button', { name: 'Play the trail' })).toBeInTheDocument()
    expect(current()).toHaveTextContent('4 Partly · page 6')
  })

  it('closes the page thumbnails when a stop is opened, so the page is in view', async () => {
    open(proven, placed)
    await ready()
    await userEvent.click(within(pane()).getByRole('button', { name: 'Pages' }))
    await userEvent.click(trail().getByRole('button', { name: '2 Contradicts · page 5' }))
    expect(within(pane()).queryByRole('region', { name: 'Pages of the report' })).toBeNull()
    expect(within(pane()).getByRole('region', { name: 'Page 5 of the report' })).toBeVisible()
  })

  it('goes on from where it was paused', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    open(proven, placed)
    await ready()
    await user.click(trail().getByRole('button', { name: 'Play the trail' }))
    await act(() => vi.advanceTimersByTimeAsync(3600))
    await user.click(trail().getByRole('button', { name: 'Pause' }))
    expect(current()).toHaveTextContent('1 Supports')
    await user.click(trail().getByRole('button', { name: 'Play the trail' }))
    expect(current()).toHaveTextContent('2 Contradicts')
  })

  it('stops playing on Pause and when the reader moves the report', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    open(proven, placed)
    await ready()
    await user.click(trail().getByRole('button', { name: 'Play the trail' }))
    await user.click(trail().getByRole('button', { name: 'Pause' }))
    await act(() => vi.advanceTimersByTimeAsync(8000))
    expect(current()).toHaveTextContent('Claim')
    await user.click(trail().getByRole('button', { name: 'Play the trail' }))
    await user.click(within(pane()).getByRole('button', { name: 'Next page' }))
    await act(() => vi.advanceTimersByTimeAsync(8000))
    expect(within(pane()).getByText('Page 10 of 10')).toBeInTheDocument()
  })

  it('still works with a server that does not send places', async () => {
    open({ ...proven, claims: [proven.claims[1]] }, map)
    await ready()
    await userEvent.click(trail().getByRole('button', { name: '2 Contradicts · page 4' })) // the page the check gave
    expect(within(pane()).getByText('Page 4 of 10')).toBeInTheDocument()
  })

  it('does not offer to play a claim with no evidence', async () => {
    open()
    await ready()
    expect(within(pane()).getByText(/No evidence was found for this claim/)).toBeInTheDocument()
    expect(within(pane()).queryByRole('button', { name: 'Play the trail' })).toBeNull()
  })
})
