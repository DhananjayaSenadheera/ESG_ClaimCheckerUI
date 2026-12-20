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
  const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/health') return new Response('Healthy')
    const key = `${init?.method ?? 'GET'} ${url}`
    if (key === 'GET /api/v1/me') return json(200, { email: 'me@example.test', roles })
    if (key === 'GET /api/v1/companies') return json(200, [])
    const h = routes[key]
    if (!h) throw new Error(`Unexpected request ${key}`)
    return h(init)
  })
  vi.stubGlobal('fetch', f)
  return f
}

const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>)
afterEach(() => vi.unstubAllGlobals())

const snapshot = { id: 's1', retrievedAt: '2026-12-20T21:00:00Z', sourceUpdatedAt: '2026-12-17T14:50:00Z', rows: 16335, fileHash: 'ab'.repeat(32), url: 'https://example.test' }
const tesco = { key: '40000123', name: 'Tesco PLC', location: 'United Kingdom', sector: 'Retail', nearTermStatus: 'Targets set', netZeroStatus: 'Targets set', datePublished: null }
const bank = { ...tesco, key: '40000999', name: 'Tesco Bank Ltd', nearTermStatus: 'Committed', netZeroStatus: null }
const company = { id: 'c1', name: 'Tesco PLC', registryNumber: null, sector: null, country: null, reports: [] }

describe('evidence', () => {
  it('lets an admin fetch the SBTi file and shows how fresh it is', async () => {
    let latest: unknown = null
    fakeApi(['Admin'], {
      'GET /api/v1/evidence/sbti': () => json(200, { latest }),
      'POST /api/v1/evidence/sbti/import': () => { latest = snapshot; return json(200, snapshot) },
    })
    renderAt('/evidence')
    const table = await screen.findByRole('table', { name: 'Evidence sources' })
    expect(table).toHaveTextContent('Not fetched yet')
    await userEvent.click(screen.getByRole('button', { name: 'Fetch the latest SBTi file' }))
    expect(await screen.findByText('Stored 16,335 companies from the SBTi file.')).toBeInTheDocument()
    expect(await within(table).findByText('16,335')).toBeInTheDocument()
  })

  it('shows an import error and hides the controls from non-admins', async () => {
    fakeApi(['Admin'], {
      'GET /api/v1/evidence/sbti': () => json(200, { latest: null }),
      'POST /api/v1/evidence/sbti/import': () => json(422, { error: 'The file has no target status column. Columns found: Foo.' }),
    })
    renderAt('/evidence')
    await userEvent.click(await screen.findByRole('button', { name: 'Fetch the latest SBTi file' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('no target status column')
  })

  it('viewers see the source but cannot fetch', async () => {
    fakeApi(['Viewer'], { 'GET /api/v1/evidence/sbti': () => json(200, { latest: snapshot }) })
    renderAt('/evidence')
    expect(await screen.findByRole('table', { name: 'Evidence sources' })).toHaveTextContent('16,335')
    expect(screen.queryByRole('button', { name: 'Fetch the latest SBTi file' })).not.toBeInTheDocument()
  })

  it('an analyst matches a company to its SBTi entry from the suggestions', async () => {
    let decided: string | null | undefined
    fakeApi(['Analyst'], {
      'GET /api/v1/companies/c1': () => json(200, company),
      'GET /api/v1/companies/c1/sbti': () => json(200, decided === undefined
        ? { snapshot, decision: 'Undecided', record: null, decidedAt: null, suggestions: [tesco, bank] }
        : { snapshot, decision: 'Matched', record: tesco, decidedAt: '2026-12-20T21:05:00Z', suggestions: [] }),
      'PUT /api/v1/companies/c1/sbti': (init) => { decided = (JSON.parse(String(init?.body)) as { key: string | null }).key; return json(204) },
    })
    renderAt('/companies/c1')
    const suggestions = await screen.findByRole('table', { name: 'SBTi suggestions' })
    const row = within(suggestions).getByText('Tesco PLC').closest('tr')!
    expect(within(row).getAllByText('Targets set')[0]).toHaveClass('tone-ok')
    await userEvent.click(within(row).getByRole('button', { name: 'This is the company' }))
    expect(decided).toBe('40000123')
    expect(await screen.findByText('Matched to')).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'SBTi suggestions' })).not.toBeInTheDocument()
  })

  it('an analyst can search the SBTi list or mark the company as not listed', async () => {
    let decided: string | null | undefined
    fakeApi(['Analyst'], {
      'GET /api/v1/companies/c1': () => json(200, company),
      'GET /api/v1/companies/c1/sbti': () => json(200, decided === undefined
        ? { snapshot, decision: 'Undecided', record: null, decidedAt: null, suggestions: [] }
        : { snapshot, decision: 'NotListed', record: null, decidedAt: '2026-12-20T21:05:00Z', suggestions: [] }),
      'GET /api/v1/evidence/sbti/search?q=Tes': () => json(200, [bank]),
      'PUT /api/v1/companies/c1/sbti': (init) => { decided = (JSON.parse(String(init?.body)) as { key: string | null }).key; return json(204) },
    })
    renderAt('/companies/c1')
    await userEvent.type(await screen.findByLabelText('Search the SBTi list'), 'Tes')
    await userEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(await screen.findByRole('table', { name: 'SBTi search results' })).toHaveTextContent('Tesco Bank Ltd')
    await userEvent.click(screen.getByRole('button', { name: 'Not in the SBTi list' }))
    expect(decided).toBeNull()
    expect(await screen.findByText(/Marked as not in the SBTi list/)).toBeInTheDocument()
  })

  it('says where to get SBTi data when there is none', async () => {
    fakeApi(['Analyst'], {
      'GET /api/v1/companies/c1': () => json(200, company),
      'GET /api/v1/companies/c1/sbti': () => json(200, { snapshot: null, decision: 'Undecided', record: null, decidedAt: null, suggestions: [] }),
    })
    renderAt('/companies/c1')
    const empty = await screen.findByText(/No SBTi data yet/)
    expect(within(empty).getByRole('link', { name: 'Evidence' })).toHaveAttribute('href', '/evidence')
  })
})
