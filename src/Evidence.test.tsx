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
    if (key === 'GET /api/v1/evidence/registries' && !routes[key]) return json(200, [])
    if (key === 'GET /api/v1/evidence/offsets' && !routes[key]) return json(200, { latest: null })
    if (key.startsWith('GET /api/v1/companies/') && key.endsWith('/offsets') && !routes[key]) return json(200, { hasData: false, asOf: null, linked: [], suggestions: [], years: [] })
    if (key.startsWith('GET /api/v1/companies/') && key.endsWith('/rulings') && !routes[key]) return json(200, { linked: [] })
    if (key.includes('/boundary/match?') && !routes[key]) return json(200, { status: 'NotListed', item: null, reportId: null, reportTitle: null })
    if (key.includes('/registries/ownership?') && !routes[key]) return json(200, { match: 'NotFound', lei: null, legalName: null, entityStatus: null, parentLei: null, parentName: null, parentCountry: null, checkedAt: null, sameName: false })
    if (key.startsWith('GET /api/v1/companies/') && key.endsWith('/registries') && !routes[key]) return json(200, { hasData: false, linked: [], suggestions: [], years: [], notListedSchemes: [] })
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
    const table = await screen.findByRole('table', { name: 'Outside evidence sources' })
    expect(table).toHaveTextContent('Not fetched yet')
    await userEvent.click(screen.getByRole('button', { name: 'Fetch the latest SBTi file' }))
    expect(await screen.findByText('Stored 16,335 companies from the SBTi file.')).toBeInTheDocument()
    expect(await within(table).findByText('16,335 companies')).toBeInTheDocument()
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
    expect(await screen.findByRole('table', { name: 'Outside evidence sources' })).toHaveTextContent('16,335 companies')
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

  it('lets an admin fetch the registries, and shows each file', async () => {
    let fetched = false
    const reg = (source: string, scheme: string) => ({ scheme, source, latest: fetched ? { ...snapshot, rows: 25192 } : null })
    fakeApi(['Admin'], {
      'GET /api/v1/evidence/sbti': () => json(200, { latest: snapshot }),
      'GET /api/v1/evidence/registries': () => json(200, [reg('EU ETS verified emissions', 'EU'), reg('EU ETS operators', 'EU'), reg('UK ETS compliance report', 'UK')]),
      'POST /api/v1/evidence/registries/eu/import': () => { fetched = true; return json(200, [snapshot, snapshot]) },
    })
    renderAt('/evidence')
    const table = await screen.findByRole('table', { name: 'Outside evidence sources' })
    expect(await within(table).findByText('EU ETS operators')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Fetch the EU registry files' }))
    expect(await screen.findByText('Stored the EU verified emissions and operators files.')).toBeInTheDocument()
    expect(await within(table).findAllByText('25,192 installations')).toHaveLength(2)
  })

  it('links a suggested registry account holder and shows verified emissions by year', async () => {
    let linked = false
    const shell = { scheme: 'EU', holderKey: 'shell uk', holder: 'Shell UK Limited', sites: 13, country: 'GB', byRegistrationNumber: true }
    fakeApi(['Analyst'], {
      'GET /api/v1/companies/c1': () => json(200, company),
      'GET /api/v1/companies/c1/sbti': () => json(200, { snapshot: null, decision: 'Undecided', record: null, decidedAt: null, suggestions: [] }),
      'GET /api/v1/companies/c1/registries': () => json(200, linked
        ? { hasData: true, linked: [shell], suggestions: [], years: [{ scheme: 'EU', year: 2019, tonnes: 1852874, sites: 12 }], notListedSchemes: [] }
        : { hasData: true, linked: [], suggestions: [shell], years: [], notListedSchemes: [] }),
      'GET /api/v1/companies/c1/registries/ownership?holder=Shell%20UK%20Limited&country=GB': () => json(200, {
        match: 'Belongs', lei: '549300X', legalName: 'SHELL U.K. LIMITED', entityStatus: 'ACTIVE', parentLei: '21380068', parentName: 'SHELL PLC', parentCountry: 'GB',
        checkedAt: '2026-12-22T00:00:00Z', sameName: true }),
      'PUT /api/v1/companies/c1/registries': (init) => {
        expect(JSON.parse(String(init?.body))).toEqual({ scheme: 'EU', holderKey: 'shell uk', linked: true })
        linked = true
        return json(204)
      },
    })
    renderAt('/companies/c1')
    const suggested = await screen.findByRole('table', { name: 'Suggested account holders' })
    expect(within(suggested).getByText('Same company number')).toBeInTheDocument()
    expect(await within(suggested).findByText('Belongs to this company')).toBeInTheDocument() // owner looked up in GLEIF
    expect(within(suggested).getByText(/Group parent: SHELL PLC \(GB\)/)).toBeInTheDocument()
    expect(within(suggested).getByRole('link', { name: 'GLEIF record' })).toHaveAttribute('href', 'https://search.gleif.org/#/record/549300X')
    await userEvent.click(within(suggested).getByRole('button', { name: 'Link to this company' }))
    const years = await screen.findByRole('table', { name: 'Verified emissions by year' })
    expect(years).toHaveTextContent('1,852,874')
    expect(within(screen.getByRole('table', { name: 'Linked account holders' })).getByRole('button', { name: 'Unlink' })).toBeInTheDocument()
  })

  it('lets an admin fetch the offset registries', async () => {
    let latest: unknown = null
    fakeApi(['Admin'], {
      'GET /api/v1/evidence/sbti': () => json(200, { latest: snapshot }),
      'GET /api/v1/evidence/offsets': () => json(200, { latest }),
      'POST /api/v1/evidence/offsets/import': () => { latest = { ...snapshot, rows: 495403 }; return json(200, latest) },
    })
    renderAt('/evidence')
    await userEvent.click(await screen.findByRole('button', { name: 'Fetch the offsets file' }))
    expect(await screen.findByText('Stored 495,403 retirements.')).toBeInTheDocument()
    expect(await within(screen.getByRole('table', { name: 'Outside evidence sources' })).findByText('495,403 retirements')).toBeInTheDocument()
  })

  it('links a name from the offset registries and shows the credits retired by year', async () => {
    let linked = false
    const shell = { nameKey: 'shell', name: 'Shell', credits: 42075172.4, firstYear: 2019, lastYear: 2026 }
    const partner = { nameKey: 'delta shell partnership', name: 'Delta; Shell partnership', credits: 50, firstYear: 2018, lastYear: 2018 }
    fakeApi(['Analyst'], {
      'GET /api/v1/companies/c1': () => json(200, company),
      'GET /api/v1/companies/c1/sbti': () => json(200, { snapshot: null, decision: 'Undecided', record: null, decidedAt: null, suggestions: [] }),
      'GET /api/v1/companies/c1/offsets': () => json(200, { hasData: true, asOf: '2026-06-01T20:33:13Z', linked: linked ? [shell] : [], suggestions: linked ? [] : [shell],
        years: linked ? [{ year: 2025, registry: 'Verra', credits: 10247598 }] : [] }),
      'GET /api/v1/evidence/offsets/search?q=shell': () => json(200, [shell, partner]),
      'PUT /api/v1/companies/c1/offsets': (init) => {
        expect(JSON.parse(String(init?.body))).toEqual({ nameKey: 'shell', linked: true })
        linked = true
        return json(204)
      },
    })
    renderAt('/companies/c1')
    const suggested = await screen.findByRole('table', { name: 'Suggested names' })
    expect(suggested).toHaveTextContent('42,075,172')
    expect(suggested).toHaveTextContent('2019 to 2026')
    await userEvent.click(within(suggested).getByRole('button', { name: 'Link to this company' }))
    expect(await screen.findByRole('table', { name: 'Credits retired by year' })).toHaveTextContent('10,247,598')
    expect(screen.getByRole('link', { name: 'OffsetsDB by CarbonPlan' })).toBeInTheDocument()
    await userEvent.type(screen.getByRole('textbox', { name: 'Search the offset registries by name' }), 'shell{Enter}')
    const found = await screen.findByRole('table', { name: 'Offset registry search results' })
    expect(within(found).getByText('Delta; Shell partnership')).toBeInTheDocument()
    expect(within(found).queryByText('Shell')).toBeNull() // already linked
  })

  it('finds ASA rulings for a company and links one about it', async () => {
    let linked: unknown[] = []
    const hit = { body: 'ASA', url: 'https://www.asa.org.uk/rulings/tesco-stores-ltd-g21-1128264-tesco-stores-ltd.html', title: 'Tesco Stores Ltd t/a Tesco',
      outcome: 'Upheld', date: '08 June 2022', summary: 'Ads made misleading claims that Plant Chef products were better for the planet.', environmental: true }
    fakeApi(['Analyst'], {
      'GET /api/v1/companies/c1': () => json(200, company),
      'GET /api/v1/companies/c1/sbti': () => json(200, { snapshot: null, decision: 'Undecided', record: null, decidedAt: null, suggestions: [] }),
      'GET /api/v1/companies/c1/rulings': () => json(200, { linked }),
      'GET /api/v1/companies/c1/rulings/search': () => json(200, [hit]),
      'PUT /api/v1/companies/c1/rulings': (init) => {
        expect(JSON.parse(String(init?.body))).toEqual({ url: hit.url, linked: true })
        linked = [{ ...hit, outcome: 'Upheld', date: '08 June 2022', media: 'Television', retrievedAt: '2026-12-21T10:00:00Z' }]
        return json(204)
      },
    })
    renderAt('/companies/c1')
    await userEvent.click(await screen.findByRole('button', { name: 'Find rulings' }))
    const found = await screen.findByRole('table', { name: 'Rulings and cases found in the search' })
    expect(within(found).getByText('Upheld')).toHaveClass('tone-bad')
    await userEvent.click(within(found).getByRole('button', { name: 'About this company' }))
    const linkedTable = await screen.findByRole('table', { name: 'Rulings and cases linked to this company' })
    expect(within(linkedTable).getByRole('link', { name: 'Tesco Stores Ltd t/a Tesco' })).toHaveAttribute('href', hit.url)
    expect(screen.queryByRole('button', { name: 'About this company' })).not.toBeInTheDocument()
  })

  it('warns beside a ruling about a business the report leaves out, such as a joint venture', async () => {
    const mobile = { body: 'ASA', url: 'https://www.asa.org.uk/rulings/tesco-mobile-ltd.html', title: 'Tesco Mobile Ltd', outcome: 'Upheld', date: '01 May 2024', summary: null, environmental: false }
    const stores = { ...mobile, url: 'https://www.asa.org.uk/rulings/tesco-stores.html', title: 'Tesco Stores Ltd' }
    fakeApi(['Analyst'], {
      'GET /api/v1/companies/c1': () => json(200, company),
      'GET /api/v1/companies/c1/sbti': () => json(200, { snapshot: null, decision: 'Undecided', record: null, decidedAt: null, suggestions: [] }),
      'GET /api/v1/companies/c1/rulings/search': () => json(200, [mobile, stores]),
      'GET /api/v1/companies/c1/boundary/match?name=Tesco%20Mobile%20Ltd': () => json(200, {
        status: 'Outside', item: { name: 'Tesco Mobile', kind: 'JointVenture', quote: 'q', page: 7, quoteFound: true }, reportId: 'r1', reportTitle: 'Sustainability report 2025' }),
    })
    renderAt('/companies/c1')
    await userEvent.click(await screen.findByRole('button', { name: 'Find rulings' }))
    const found = await screen.findByRole('table', { name: 'Rulings and cases found in the search' })
    const mobileRow = within(found).getByRole('link', { name: 'Tesco Mobile Ltd' }).closest('tr')!
    expect(await within(mobileRow).findByText('Left out of the report: joint venture')).toBeInTheDocument()
    expect(mobileRow).toHaveTextContent('outside Sustainability report 2025 (page 7)')
    const storesRow = within(found).getByRole('link', { name: 'Tesco Stores Ltd' }).closest('tr')!
    expect(within(storesRow).queryByText(/Left out of the report/)).not.toBeInTheDocument()
  })
})
