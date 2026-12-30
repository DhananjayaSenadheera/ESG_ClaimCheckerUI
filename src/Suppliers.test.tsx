import { StrictMode } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useNavigate } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { dateAndTime } from './api/dates'
import { leiNote, newest, noParentReason, statusText, statusTone, type SupplierView } from './api/suppliers'
import { SessionProvider } from './auth/SessionProvider'

type Handler = (init?: RequestInit) => Response | Promise<Response>
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function fakeApi(roles: string[], routes: Record<string, Handler>) {
  const asked: string[] = []
  let step = 1
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(input)}`
    if (key === 'GET /health') return new Response('Healthy')
    if (key === 'GET /api/v1/me') return json(200, { email: 'me@example.test', roles })
    if (key === 'GET /api/v1/companies') return json(200, [])
    // The parts with public records and rules have tests of their own.
    if (key === 'GET /api/v1/supplier-rules' || key.endsWith('/screen/decisions')) return json(200, [])
    if (key.endsWith('/screen')) return json(200, { step, names: ['Hazel'], ownNames: false, rules: [], search: null, result: null, seen: null, links: [] })
    asked.push(key)
    const h = routes[key]
    if (!h) throw new Error(`Unexpected request ${key}`)
    const res = await h(init)
    const seen = await res.clone().json().catch(() => null)
    if (typeof seen?.step === 'number') step = seen.step // the records belong to the confirmation that is there now
    return res
  }))
  return asked
}
const renderAt = (path: string) => render(<StrictMode><MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter></StrictMode>)
afterEach(() => vi.unstubAllGlobals())

const at = '2026-12-29T12:00:00Z'
const bare = { id: 's1', name: 'Hazel', step: 0, company: null, parent: null }
const company = {
  number: '01234567', confirmedBy: 'me@example.test', confirmedAt: at, legalName: 'HAZEL KNITWEAR LIMITED', status: 'active', statusDetail: null,
  type: 'ltd', incorporatedOn: '1976-03-02', ceasedOn: null, address: '12 Mill Lane, Leeds', retrievedAt: at,
}
const parent = { outcome: 'Found', lei: 'HAZEL000000000000001', leiStatus: 'LAPSED', kind: 'Ultimate', parentLei: 'HAZEL000000000000009', name: 'HAZEL HOLDINGS DAC', country: 'IE', reason: null, retrievedAt: at }
const confirmed = { ...bare, step: 1, company }
const hits = {
  retrievedAt: at, total: 57, companies: [
    { number: '01234567', name: 'HAZEL KNITWEAR LIMITED', status: 'active', statusDetail: 'active-proposal-to-strike-off', incorporatedOn: '1976-03-02', address: '12 Mill Lane, Leeds' },
    { number: 'SC012345', name: 'HAZEL KNITWEAR (SCOTLAND) LIMITED', status: 'dissolved', statusDetail: null, incorporatedOn: null, address: null },
  ],
}
const S = '/api/v1/suppliers'
const search = `GET ${S}/s1/matches?q=Hazel`

describe('supplier list', () => {
  it('tells a confirmed supplier from one that is not, and "not checked" from "no parent"', async () => {
    const row = { id: 's1', name: 'Hazel', companyNumber: '01234567', legalName: 'HAZEL KNITWEAR LIMITED', status: 'active', statusDetail: 'active-proposal-to-strike-off', checkedAt: at, parentOutcome: null, parentName: null, parentCheckedAt: null }
    fakeApi(['Viewer'], { [`GET ${S}`]: () => json(200, [row,
      { ...row, id: 's2', name: 'Moss', parentOutcome: 'NoneNamed', parentCheckedAt: at },
      { id: 's3', name: 'New one', companyNumber: null, legalName: null, status: null, statusDetail: null, checkedAt: null, parentOutcome: null, parentName: null, parentCheckedAt: null }]) })
    renderAt('/suppliers')
    const table = await screen.findByRole('table', { name: 'Your suppliers' })
    const cells = (name: string) => within(within(table).getByRole('link', { name }).closest('tr')!).getAllByRole('cell').map((c) => c.textContent)
    expect(cells('Hazel').slice(1, 5)).toEqual(['HAZEL KNITWEAR LIMITED', '01234567', 'Active, may be struck off', 'Not checked'])
    expect(cells('Moss')[4]).toMatch(/^No parent namedGLEIF, 29 Dec 2026/)
    expect(cells('New one').slice(1)).toEqual(['Not confirmed', '—', '—', '—', '—'])
    expect(screen.queryByRole('form', { name: 'Add a supplier' })).not.toBeInTheDocument()
  })

  it('opens a new supplier with its suggestions, and says why adding failed', async () => {
    let taken = true
    let tried = false
    fakeApi(['Analyst'], {
      [`GET ${S}`]: () => json(200, tried ? [{ id: 's1', name: 'Hazel', companyNumber: null, legalName: null, status: null, statusDetail: null, checkedAt: null, parentOutcome: null, parentName: null, parentCheckedAt: null }] : []),
      [`POST ${S}`]: (init) => { expect(JSON.parse(String(init?.body))).toEqual({ name: 'Hazel' }); tried = true; return taken ? json(409, { error: 'Already in the list.' }) : json(201, bare) },
      [`GET ${S}/s1`]: () => json(200, bare), [search]: () => json(200, hits),
    })
    renderAt('/suppliers')
    const form = await screen.findByRole('form', { name: 'Add a supplier' })
    await userEvent.type(within(form).getByLabelText('Supplier name'), 'Hazel')
    await userEvent.click(within(form).getByRole('button', { name: 'Add supplier' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('Already in the list.')
    expect(await screen.findByRole('link', { name: 'Hazel' })).toHaveAttribute('href', '/suppliers/s1') // also when only the answer was lost
    taken = false
    await userEvent.click(within(form).getByRole('button', { name: 'Add supplier' }))
    expect(await screen.findByRole('table', { name: 'First 2 of 57 suggestions' })).toBeInTheDocument()
  })
})

describe('supplier page', () => {
  it('confirms only when a person picks a company, then looks the parent up once', async () => {
    const asked = fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, bare), [search]: () => json(200, hits),
      [`PUT ${S}/s1/company`]: (init) => { expect(JSON.parse(String(init?.body))).toEqual({ companyNumber: '01234567', step: 0 }); return json(200, confirmed) },
      [`POST ${S}/s1/parent?step=1`]: () => json(200, { ...confirmed, parent }),
    })
    renderAt('/suppliers/s1')
    const pick = await screen.findByRole('button', { name: 'Confirm this company: HAZEL KNITWEAR LIMITED, 01234567' })
    expect(screen.getByText(/^Not confirmed/)).toBeInTheDocument()
    expect(asked.some((a) => !a.startsWith('GET'))).toBe(false)
    await userEvent.click(pick)
    const facts = await screen.findByRole('region', { name: 'Registered company' })
    expect(facts).toHaveTextContent(/Private limited company/)
    expect(facts).toHaveTextContent(/Companies House, checked 29 Dec 2026/)
    const top = await screen.findByRole('link', { name: 'HAZEL HOLDINGS DAC' })
    expect(top).toHaveAttribute('href', 'https://search.gleif.org/#/record/HAZEL000000000000009')
    expect(screen.getByRole('region', { name: 'Parent company' })).toHaveTextContent(/Top parent.*\(IE\).*not renewed.*GLEIF, checked 29 Dec 2026/)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Registered company' })).toHaveFocus())
    expect(asked.filter((a) => a.startsWith('POST'))).toEqual([`POST ${S}/s1/parent?step=1`]) // once, also in strict mode
  })

  it.each([
    ['no key', () => json(503, { error: 'The key for Companies House is not set up yet.' }), 'The key for Companies House is not set up yet.'],
    ['a gateway in between', () => new Response('<html>', { status: 502 }), 'Something went wrong (502). Try again.'],
    ['no network', () => { throw new TypeError('offline') }, 'Could not reach the server. Check your connection and try again.'],
  ])('says "Not checked" and never "no match" for %s', async (_, answer, reason) => {
    let down = true
    fakeApi(['Admin'], { [`GET ${S}/s1`]: () => json(200, bare), [search]: () => (down ? answer() : json(200, { ...hits, total: 0, companies: [] })) })
    renderAt('/suppliers/s1')
    expect(await screen.findByRole('alert')).toHaveTextContent(reason)
    expect(screen.getByText('Not checked')).toBeInTheDocument()
    expect(screen.queryByText(/has no match/)).not.toBeInTheDocument()
    down = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/Companies House has no match for “Hazel”/)).toBeInTheDocument()
    expect(screen.queryByText('Not checked')).not.toBeInTheDocument()
  })

  it('searches with other words or a number', async () => {
    fakeApi(['Admin'], {
      [`GET ${S}/s1`]: () => json(200, bare), [search]: () => json(200, { ...hits, total: 0, companies: [] }),
      [`GET ${S}/s1/matches?q=SC012345`]: () => json(200, { ...hits, total: 1, companies: [hits.companies[1]] }),
    })
    renderAt('/suppliers/s1')
    const words = await screen.findByLabelText('Company name or number')
    expect(words).toHaveValue('Hazel')
    await userEvent.clear(words)
    await userEvent.type(words, 'SC012345{Enter}')
    const table = await screen.findByRole('table', { name: 'Suggestions' })
    expect(within(table).getByText('Dissolved')).toBeInTheDocument()
  })

  it('shows what someone else decided first', async () => {
    let views = 0
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, views++ < 2 ? bare : { ...confirmed, company: { ...company, number: 'SC012345', legalName: 'OTHER LIMITED' }, parent }), // strict mode loads twice
      [search]: () => json(200, hits), [`PUT ${S}/s1/company`]: () => json(409, { error: 'Someone else changed this supplier in the meantime.' }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
    expect(await screen.findByText('Confirmed as OTHER LIMITED, SC012345.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Someone else changed this supplier')
  })

  it('keeps saying so when the parent of that company is still to be looked up', async () => {
    let views = 0
    const other = { ...confirmed, company: { ...company, number: 'SC012345', legalName: 'OTHER LIMITED' } }
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, views++ < 2 ? bare : other),
      [search]: () => json(200, hits), [`PUT ${S}/s1/company`]: () => json(409, { error: 'Someone else changed this supplier in the meantime.' }),
      [`POST ${S}/s1/parent?step=1`]: () => json(200, { ...other, parent }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
    expect(await screen.findByRole('link', { name: 'HAZEL HOLDINGS DAC' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Someone else changed this supplier')
  })

  it('never goes back to an older decision while it loads the newer one', async () => {
    let views = 0
    let show: (r: Response) => void = () => {}
    const asked = fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => (views++ < 2 ? json(200, bare) : new Promise<Response>((done) => { show = done })),
      [search]: () => json(200, hits), [`PUT ${S}/s1/company`]: () => json(200, { ...confirmed, parent }),
      [`DELETE ${S}/s1/company?step=1`]: () => json(409, { error: 'Someone else changed this supplier in the meantime.' }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'This is the wrong company' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, take it back' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this supplier')
    expect(screen.queryByText(/^Not confirmed/)).not.toBeInTheDocument()
    expect(asked.filter((a) => a === search)).toHaveLength(2) // strict mode's two, and none after
    show(json(200, { ...confirmed, step: 3, company: { ...company, legalName: 'OTHER LIMITED' }, parent }))
    expect(await screen.findByText('Confirmed as OTHER LIMITED, 01234567.')).toBeInTheDocument()
  })

  it.each([
    ['a refusal', () => json(409, { error: 'Someone else changed this supplier in the meantime.' })],
    ['a parent', () => json(200, { ...confirmed, parent })],
  ])('lets a wrong company be taken back while the parent is still being looked up, and drops %s that comes after', async (_, late) => {
    let answer: (r: Response) => void = () => {}
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, confirmed), [search]: () => json(200, hits),
      [`POST ${S}/s1/parent?step=1`]: () => new Promise<Response>((done) => { answer = done }),
      [`DELETE ${S}/s1/company?step=1`]: () => json(200, { ...bare, step: 2 }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: 'This is the wrong company' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, take it back' }))
    expect(await screen.findByRole('table', { name: 'First 2 of 57 suggestions' })).toBeInTheDocument()
    await act(async () => answer(late()))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(/^Not confirmed/)).toBeInTheDocument()
  })

  it.each([
    ['another company', { ...confirmed, step: 3, company: { ...company, number: 'SC012345', legalName: 'OTHER LIMITED' }, parent }, 'Confirmed as OTHER LIMITED, SC012345.'],
    ['no company', { ...bare, step: 2 }, /^Not confirmed/],
  ])('says that someone else changed it when the parent was asked for, and shows %s', async (_, now, text) => {
    let changed = false
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, changed ? now : { ...confirmed, parent }), [search]: () => json(200, hits),
      [`POST ${S}/s1/parent?step=1`]: () => { changed = true; return json(409, { error: 'Someone else changed this supplier in the meantime.' }) },
    })
    renderAt('/suppliers/s1')
    const region = await screen.findByRole('region', { name: 'Parent company' })
    await userEvent.click(within(region).getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Someone else changed this supplier')
  })

  it('tells a screen reader the parent it shows, not an older answer that came in late', async () => {
    let answer: (r: Response) => void = () => {}
    const newer = { ...parent, retrievedAt: '2026-12-29T12:05:00Z' }
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, { ...confirmed, parent: { ...parent, retrievedAt: '2026-12-29T11:00:00Z' } }),
      [`POST ${S}/s1/parent?step=1`]: () => new Promise<Response>((done) => { answer = done }),
      [`POST ${S}/s1/company/check?step=1`]: () => json(200, { ...confirmed, parent: newer }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(within(await screen.findByRole('region', { name: 'Parent company' })).getByRole('button', { name: 'Check again' }))
    await userEvent.click(within(screen.getByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' }))
    await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent?.startsWith('Companies House checked'))).toBe(true))
    await act(async () => answer(json(200, { ...confirmed, parent: { ...parent, outcome: 'NoneNamed', kind: null, parentLei: null, name: null, country: null, retrievedAt: at } })))
    expect(screen.getByRole('link', { name: 'HAZEL HOLDINGS DAC' })).toBeInTheDocument()
    expect(screen.queryByText(/No parent named/)).not.toBeInTheDocument()
    expect(screen.getByText('Parent company found: HAZEL HOLDINGS DAC.')).toBeInTheDocument()
  })

  it.each([
    ['succeeds', () => json(200, { ...confirmed, parent })],
    ['fails', () => json(503, { error: 'Companies House did not answer.' })],
  ])('says that someone else changed it, also when a check of the company under way then %s', async (_, end) => {
    let changed = false
    let answer: (r: Response) => void = () => {}
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, changed ? { ...bare, step: 2 } : { ...confirmed, parent }), [search]: () => json(200, hits),
      [`POST ${S}/s1/company/check?step=1`]: () => new Promise<Response>((done) => { answer = done }),
      [`POST ${S}/s1/parent?step=1`]: () => { changed = true; return json(409, { error: 'Someone else changed this supplier in the meantime.' }) },
    })
    renderAt('/suppliers/s1')
    await userEvent.click(within(await screen.findByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' }))
    await userEvent.click(within(screen.getByRole('region', { name: 'Parent company' })).getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText(/^Not confirmed/)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Someone else changed this supplier')
    await act(async () => answer(end()))
    expect(screen.getByRole('alert')).toHaveTextContent('Someone else changed this supplier')
  })

  it('says that someone else changed it, also when the page already shows the change', async () => {
    let changed = false
    let answer: (r: Response) => void = () => {}
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, changed ? { ...bare, step: 2 } : { ...confirmed, parent }), [search]: () => json(200, hits),
      [`POST ${S}/s1/company/check?step=1`]: () => { changed = true; return json(503, { error: 'Companies House did not answer.' }) },
      [`POST ${S}/s1/parent?step=1`]: () => new Promise<Response>((done) => { answer = done }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(within(await screen.findByRole('region', { name: 'Parent company' })).getByRole('button', { name: 'Check again' }))
    await userEvent.click(within(screen.getByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText(/^Not confirmed/)).toBeInTheDocument()
    await act(async () => answer(json(409, { error: 'Someone else changed this supplier in the meantime.' })))
    expect(screen.getByRole('alert')).toHaveTextContent('Someone else changed this supplier')
  })

  it('says that someone else changed it, also after a decision here that failed', async () => {
    let changed = false
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, changed ? { ...bare, step: 2 } : { ...confirmed, parent }), [search]: () => json(200, hits),
      [`DELETE ${S}/s1/company?step=1`]: () => json(500, { error: 'It failed.' }),
      [`POST ${S}/s1/parent?step=1`]: () => { changed = true; return json(409, { error: 'Someone else changed this supplier in the meantime.' }) },
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: 'This is the wrong company' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, take it back' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('It failed.')
    await userEvent.click(within(screen.getByRole('region', { name: 'Parent company' })).getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText(/^Not confirmed/)).toBeInTheDocument()
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Someone else changed this supplier')
  })

  it.each([
    ['is still there after a decision here that failed', () => json(500, { error: 'It failed.' }), ['Someone else changed this supplier in the meantime.', 'It failed.']],
    ['is gone after a decision here that worked', () => json(200, { ...bare, step: 2 }), []],
  ])('a change by someone else that was shown before %s', async (_, end, left) => {
    let views = 0
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => (views++ < 2 ? json(200, { ...confirmed, parent }) : json(503, { error: 'Not now.' })), [search]: () => json(200, hits),
      [`POST ${S}/s1/parent?step=1`]: () => json(409, { error: 'Someone else changed this supplier in the meantime.' }),
      [`DELETE ${S}/s1/company?step=1`]: end,
    })
    renderAt('/suppliers/s1')
    await userEvent.click(within(await screen.findByRole('region', { name: 'Parent company' })).getByRole('button', { name: 'Check again' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this supplier')
    await userEvent.click(screen.getByRole('button', { name: 'This is the wrong company' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, take it back' }))
    await waitFor(() => expect(screen.queryAllByRole('alert').map((a) => a.textContent)).toEqual(left))
  })

  it('keeps the newer change by someone else when an older one comes in after it, and brings it into view', async () => {
    let answer: (r: Response) => void = () => {}
    let seen = 0
    Element.prototype.scrollIntoView = () => { seen++ }
    try {
      fakeApi(['Analyst'], {
        [`GET ${S}/s1`]: () => json(200, seen ? { ...bare, step: 4 } : confirmed), [search]: () => json(200, hits),
        [`POST ${S}/s1/parent?step=1`]: () => new Promise<Response>((done) => { answer = done }),
        [`DELETE ${S}/s1/company?step=1`]: () => json(200, { ...bare, step: 2 }),
        [`PUT ${S}/s1/company`]: () => json(409, { error: 'Someone else changed this supplier in the meantime.' }),
      })
      renderAt('/suppliers/s1')
      await userEvent.click(await screen.findByRole('button', { name: 'This is the wrong company' }))
      await userEvent.click(screen.getByRole('button', { name: 'Yes, take it back' }))
      await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this supplier')
      await waitFor(() => expect(seen).toBeGreaterThan(0))
      await act(async () => answer(json(409, { error: 'Someone else changed this supplier in the meantime.' })))
      expect(screen.getByRole('alert')).toHaveTextContent('Someone else changed this supplier')
    } finally { delete (Element.prototype as Partial<Element>).scrollIntoView }
  })

  it('says nothing about a parent that was asked for while the company was being taken back here', async () => {
    let taken: (r: Response) => void = () => {}
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, { ...confirmed, parent }), [search]: () => json(200, hits),
      [`DELETE ${S}/s1/company?step=1`]: () => new Promise<Response>((done) => { taken = done }),
      [`POST ${S}/s1/parent?step=1`]: () => json(409, { error: 'Someone else changed this supplier in the meantime.' }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: 'This is the wrong company' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, take it back' }))
    await userEvent.click(within(screen.getByRole('region', { name: 'Parent company' })).getByRole('button', { name: 'Check again' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await act(async () => taken(json(200, { ...bare, step: 2 })))
    expect(await screen.findByText(/^Not confirmed/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says that someone else changed it when the decision made here meanwhile failed, and both', async () => {
    let answer: (r: Response) => void = () => {}
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, { ...confirmed, parent }), [`DELETE ${S}/s1/company?step=1`]: () => json(500, { error: 'It failed.' }),
      [`POST ${S}/s1/parent?step=1`]: () => new Promise<Response>((done) => { answer = done }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(within(await screen.findByRole('region', { name: 'Parent company' })).getByRole('button', { name: 'Check again' }))
    await userEvent.click(screen.getByRole('button', { name: 'This is the wrong company' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, take it back' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('It failed.')
    await act(async () => answer(json(409, { error: 'Someone else changed this supplier in the meantime.' })))
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual(['Someone else changed this supplier in the meantime.', 'It failed.'])
  })

  it.each(['company first', 'parent first'])('shows a check that failed and a change by someone else side by side, %s', async (order) => {
    let views = 0
    const answers: Record<string, (r: Response) => void> = {}
    const later = (name: string) => () => new Promise<Response>((done) => { answers[name] = done })
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => (views++ < 2 ? json(200, { ...confirmed, parent }) : json(503, { error: 'Not now.' })),
      [`POST ${S}/s1/company/check?step=1`]: later('company'), [`POST ${S}/s1/parent?step=1`]: later('parent'),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(within(await screen.findByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' }))
    await userEvent.click(within(screen.getByRole('region', { name: 'Parent company' })).getByRole('button', { name: 'Check again' }))
    const end = { company: () => answers.company(json(503, { error: 'Companies House did not answer.' })), parent: () => answers.parent(json(409, { error: 'Someone else changed this supplier in the meantime.' })) }
    for (const name of order === 'company first' ? ['company', 'parent'] as const : ['parent', 'company'] as const) await act(async () => end[name]())
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual(['Someone else changed this supplier in the meantime.', 'Not checked. Companies House did not answer.'])
  })

  it('tells a screen reader nothing about a check of an earlier company', async () => {
    let changed = false
    let answer: (r: Response) => void = () => {}
    const other = { ...confirmed, step: 3, company: { ...company, number: 'SC012345', legalName: 'OTHER LIMITED', status: 'dissolved' }, parent }
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, changed ? other : { ...confirmed, parent }),
      [`POST ${S}/s1/company/check?step=1`]: () => new Promise<Response>((done) => { answer = done }),
      [`POST ${S}/s1/parent?step=1`]: () => { changed = true; return json(503, { error: 'GLEIF did not answer.' }) },
    })
    renderAt('/suppliers/s1')
    await userEvent.click(within(await screen.findByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' }))
    await userEvent.click(within(screen.getByRole('region', { name: 'Parent company' })).getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('Confirmed as OTHER LIMITED, SC012345.')).toBeInTheDocument()
    await act(async () => answer(json(200, { ...confirmed, parent })))
    expect(screen.queryByText(/^Companies House checked/)).not.toBeInTheDocument()
  })

  it('tells a screen reader the newer parent when one comes in after the answer', async () => {
    let views = 0
    let reread: (r: Response) => void = () => {}
    const newer = { ...parent, name: 'NEWER HOLDINGS S.A.', retrievedAt: '2026-12-29T12:05:00Z' }
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => (views++ < 2 ? json(200, { ...confirmed, parent: { ...parent, retrievedAt: '2026-12-29T11:00:00Z' } }) : new Promise<Response>((done) => { reread = done })),
      [`POST ${S}/s1/company/check?step=1`]: () => json(503, { error: 'Companies House did not answer.' }),
      [`POST ${S}/s1/parent?step=1`]: () => json(200, { ...confirmed, parent }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(within(await screen.findByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' }))
    await userEvent.click(within(screen.getByRole('region', { name: 'Parent company' })).getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('Parent company found: HAZEL HOLDINGS DAC.')).toBeInTheDocument()
    await act(async () => reread(json(200, { ...confirmed, parent: newer })))
    expect(screen.getByText('Parent company found: NEWER HOLDINGS S.A.')).toBeInTheDocument()
  })

  it('keeps the reason why the parent is not checked when the company is checked again', async () => {
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, confirmed), [`POST ${S}/s1/company/check?step=1`]: () => json(200, confirmed),
      [`POST ${S}/s1/parent?step=1`]: () => json(503, { error: 'GLEIF did not answer. Try again later.' }),
    })
    renderAt('/suppliers/s1')
    const box = await screen.findByRole('region', { name: 'Parent company' })
    await within(box).findByText(/GLEIF did not answer/)
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled())
    expect(box).toHaveTextContent('GLEIF did not answer.')
    expect(box).not.toHaveTextContent('Nobody has looked this up yet')
  })

  it('shows what was saved when the answer to a confirmation is lost', async () => {
    let saved = false
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, saved ? { ...confirmed, parent } : bare), [search]: () => json(200, hits),
      [`PUT ${S}/s1/company`]: () => { saved = true; return new Response('{"id":"s1","na', { status: 200 }) },
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
    expect(await screen.findByText('Confirmed as HAZEL KNITWEAR LIMITED, 01234567.')).toBeInTheDocument()
    expect(screen.queryByText(/Not checked/)).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument() // it was saved, so nothing is wrong
  })

  it('still says that no answer came when another company turns out to be confirmed, or a confirmation is still there', async () => {
    let views = 0
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, views++ < 2 ? bare : { ...confirmed, company: { ...company, number: 'SC012345', legalName: 'OTHER LIMITED' }, parent }), [search]: () => json(200, hits),
      [`PUT ${S}/s1/company`]: () => new Response('<html>', { status: 504 }), [`DELETE ${S}/s1/company?step=1`]: () => new Response('<html>', { status: 504 }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
    expect(await screen.findByText('Confirmed as OTHER LIMITED, SC012345.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'This is the wrong company' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, take it back' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('says that a confirmation was taken back, also when only the answer was lost', async () => {
    let taken = false
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, taken ? { ...bare, step: 2 } : { ...confirmed, parent }), [search]: () => json(200, hits),
      [`DELETE ${S}/s1/company?step=1`]: () => { taken = true; return new Response('<html>', { status: 504 }) },
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: 'This is the wrong company' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, take it back' }))
    expect(await screen.findByText('Not confirmed: the last choice was taken back.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says whose GLEIF record it is, so that nobody takes it for the parent\'s', async () => {
    fakeApi(['Viewer'], { [`GET ${S}/s1`]: () => json(200, { ...confirmed, parent }) })
    renderAt('/suppliers/s1')
    const region = await screen.findByRole('region', { name: 'Parent company' })
    const about = within(region).getByText('The supplier’s own GLEIF record').nextElementSibling
    expect(about).toHaveTextContent('HAZEL000000000000001, not renewed, so it may be out of date')
  })

  it('keeps the error of a later choice when an earlier one turns out to be saved', async () => {
    let views = 0
    let puts = 0
    let reread: (r: Response) => void = () => {}
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => (views++ < 2 ? json(200, bare) : new Promise<Response>((done) => { reread = done })), [search]: () => json(200, hits),
      [`PUT ${S}/s1/company`]: () => (puts++ ? json(400, { error: 'The second one was refused.' }) : new Response('<html>', { status: 504 })),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
    await screen.findByRole('alert')
    await userEvent.click(screen.getByRole('button', { name: /SCOTLAND/ }))
    expect(await screen.findByText('The second one was refused.')).toBeInTheDocument()
    await act(async () => reread(json(200, { ...confirmed, parent })))
    expect(screen.getByText('Confirmed as HAZEL KNITWEAR LIMITED, 01234567.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('The second one was refused.')
  })

  it('says why a name of one letter is not looked up', async () => {
    fakeApi(['Analyst'], { [`GET ${S}/s1`]: () => json(200, { ...bare, name: 'X' }), [`GET ${S}/s1/matches?q=Xy`]: () => json(200, hits) })
    renderAt('/suppliers/s1')
    expect(await screen.findByText('Not looked up yet: type at least two characters.')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Company name or number'), 'y{Enter}')
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(screen.queryByText(/Not looked up yet/)).not.toBeInTheDocument()
  })

  it('shows what was saved when something in between fails after a confirmation', async () => {
    let saved = false
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, saved ? { ...confirmed, parent } : bare), [search]: () => json(200, hits),
      [`PUT ${S}/s1/company`]: () => { saved = true; return new Response('<html>', { status: 504 }) },
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
    expect(await screen.findByText('Confirmed as HAZEL KNITWEAR LIMITED, 01234567.')).toBeInTheDocument()
    expect(screen.queryByText(/Not checked/)).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument() // it was saved, so nothing is wrong
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Registered company' })).toHaveFocus()) // the pressed button is gone
  })

  it('keeps the parent when an answer about the company set out before it was known', async () => {
    let answer: (r: Response) => void = () => {}
    let found: (r: Response) => void = () => {}
    const asked = fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, confirmed),
      [`POST ${S}/s1/parent?step=1`]: () => new Promise<Response>((done) => { found = done }),
      [`POST ${S}/s1/company/check?step=1`]: () => new Promise<Response>((done) => { answer = done }),
    })
    renderAt('/suppliers/s1')
    const again = await screen.findByRole('button', { name: 'Check again' })
    await userEvent.click(again)
    expect(again).toHaveFocus()
    await userEvent.click(again) // it is still at it
    expect(asked.filter((a) => a.includes('/company/check'))).toHaveLength(1)
    await act(async () => found(json(200, { ...confirmed, parent })))
    expect(screen.getByText('Parent company found: HAZEL HOLDINGS DAC.')).toHaveAttribute('role', 'status')
    await act(async () => answer(json(200, { ...confirmed, company: { ...company, status: 'liquidation', retrievedAt: '2026-12-29T12:05:00Z' } })))
    expect(screen.getByText('Companies House checked. Status: In liquidation.')).toHaveAttribute('role', 'status')
    expect(screen.getByRole('link', { name: 'HAZEL HOLDINGS DAC' })).toBeInTheDocument()
    expect(again).toHaveFocus()
  })

  it('stays as it is when the network goes away', async () => {
    let down = false
    const gone = () => { throw new TypeError('offline') }
    fakeApi(['Analyst'], { [`GET ${S}/s1`]: () => (down ? gone() : json(200, { ...confirmed, parent })), [`POST ${S}/s1/company/check?step=1`]: gone })
    renderAt('/suppliers/s1')
    await screen.findByText('HAZEL HOLDINGS DAC')
    down = true
    await userEvent.click(within(screen.getByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^No usable answer came back\. Could not reach the server\..* What you see is the check of 29 Dec 2026, \d\d:\d\d\.$/)
    expect(screen.getByText('HAZEL HOLDINGS DAC')).toBeInTheDocument()
  })

  it('opens a supplier whose long name would be cut in the middle of a character', async () => {
    const name = `${'x'.repeat(199)}\u{1F331} and more`
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, { ...bare, name }), [`GET ${S}/s1/matches?q=${'x'.repeat(199)}`]: () => json(200, { ...hits, total: 0, companies: [] }),
    })
    renderAt('/suppliers/s1')
    expect(await screen.findByText(/Companies House has no match/)).toBeInTheDocument()
  })

  it('says which company is being confirmed, and tells a screen reader how a search ended', async () => {
    const asked = fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, bare), [search]: () => json(200, hits), [`PUT ${S}/s1/company`]: () => new Promise<Response>(() => {}),
      [`GET ${S}/s1/matches?q=Moss`]: () => json(200, { ...hits, total: 0, companies: [] }),
    })
    renderAt('/suppliers/s1')
    const pick = await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ })
    expect(await screen.findByText('57 suggestions found.')).toHaveAttribute('role', 'status')
    const words = screen.getByLabelText('Company name or number')
    await userEvent.clear(words)
    await userEvent.type(words, 'Moss{Enter}')
    expect(await screen.findByText('No match found.')).toHaveAttribute('role', 'status')
    await userEvent.clear(words)
    await userEvent.type(words, 'Hazel{Enter}')
    expect(pick).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
    expect(await screen.findByText('Confirming…')).toBeInTheDocument()
    expect(screen.getAllByText('Confirm this company')).toHaveLength(1) // the other row
    expect(screen.getByText('Active, may be struck off')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /SCOTLAND/ }))
    expect(asked.filter((a) => a.startsWith('PUT'))).toHaveLength(1) // one decision at a time
  })

  it('stays unconfirmed when the register does not answer', async () => {
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, bare), [search]: () => json(200, hits),
      [`PUT ${S}/s1/company`]: () => json(503, { error: 'Companies House did not answer. Try again later. Nothing was confirmed.' }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Not checked. Companies House did not answer.')
    expect(screen.getByText(/^Not confirmed/)).toBeInTheDocument()
  })

  it('takes a confirmation back and keeps the facts when checking again fails', async () => {
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, { ...confirmed, parent }), [search]: () => json(200, hits),
      [`POST ${S}/s1/company/check?step=1`]: () => json(503, { error: 'Companies House did not answer.' }),
      [`DELETE ${S}/s1/company?step=1`]: () => json(200, { ...bare, step: 2 }),
    })
    renderAt('/suppliers/s1')
    const facts = await screen.findByRole('region', { name: 'Registered company' })
    await userEvent.click(within(facts).getByRole('button', { name: 'Check again' }))
    expect(await within(facts).findByRole('alert')).toHaveTextContent('Not checked. Companies House did not answer.')
    expect(facts).toHaveTextContent(/HAZEL KNITWEAR LIMITED/)
    await userEvent.click(within(facts).getByRole('button', { name: 'This is the wrong company' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, take it back' }))
    expect(await screen.findByRole('table', { name: 'First 2 of 57 suggestions' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Parent company' })).not.toBeInTheDocument()
  })

  it('says the parent is not checked when GLEIF does not answer, and tries again on request', async () => {
    let down = true
    const asked = fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, confirmed),
      [`POST ${S}/s1/parent?step=1`]: () => (down ? json(503, { error: 'GLEIF did not answer. Try again later.' })
        : json(200, { ...confirmed, parent: { ...parent, outcome: 'NoneNamed', kind: null, parentLei: null, name: null, country: null, reason: 'NON_CONSOLIDATING' } })),
    })
    renderAt('/suppliers/s1')
    const box = await screen.findByRole('region', { name: 'Parent company' })
    expect(await within(box).findByRole('alert')).toHaveTextContent('GLEIF did not answer.')
    expect(within(box).getByText('Not checked')).toBeInTheDocument()
    expect(asked.filter((a) => a.startsWith('POST'))).toHaveLength(1) // it does not keep asking
    down = false
    await userEvent.click(within(box).getByRole('button', { name: 'Try again' }))
    expect(await within(box).findByText(/GLEIF names no parent\. The company says that no other company includes it/)).toBeInTheDocument()
  })

  it('does not say "not checked" about facts that were saved when only the answer was lost', async () => {
    let now: SupplierView = { ...confirmed, parent } as SupplierView
    const later = '2026-12-29T12:05:00Z'
    const lost = (next: Partial<SupplierView>) => () => { now = { ...now, ...next }; return new Response('{"id":"s1","na', { status: 200 }) }
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, now),
      [`POST ${S}/s1/company/check?step=1`]: lost({ company: { ...company, status: 'liquidation', retrievedAt: later } }),
      [`POST ${S}/s1/parent?step=1`]: lost({ parent: { ...parent, name: 'NEW HOLDINGS DAC', retrievedAt: later } as SupplierView['parent'] }),
    })
    renderAt('/suppliers/s1')
    const box = (name: string) => within(screen.getByRole('region', { name }))
    await screen.findByText('HAZEL HOLDINGS DAC')
    await userEvent.click(box('Registered company').getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('In liquidation')).toBeInTheDocument()
    await userEvent.click(box('Parent company').getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('NEW HOLDINGS DAC')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(/Not checked/)).not.toBeInTheDocument())
  })

  it('says that no answer came back, and of when the facts are, when nobody knows whether it was checked', async () => {
    // Someone else checked at 12:05; our own try never got there. The page must not pass their check off as ours.
    let now = { ...confirmed, parent } as SupplierView
    const later = '2026-12-29T12:05:00Z'
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, now),
      [`POST ${S}/s1/company/check?step=1`]: () => { now = { ...now, company: { ...company, status: 'liquidation', retrievedAt: later } }; return new Response('<html>', { status: 502 }) },
      [`POST ${S}/s1/parent?step=1`]: () => { now = { ...now, parent: { ...parent, name: 'NEW HOLDINGS DAC', retrievedAt: later } as SupplierView['parent'] }; return new Response('<html>', { status: 500 }) },
    })
    renderAt('/suppliers/s1')
    const box = (name: string) => within(screen.getByRole('region', { name }))
    await screen.findByText('HAZEL HOLDINGS DAC')
    const at = dateAndTime(later)
    await userEvent.click(box('Registered company').getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('In liquidation')).toBeInTheDocument()
    expect(box('Registered company').getByRole('alert')).toHaveTextContent(`No usable answer came back. Something went wrong (502). Try again. What you see is the check of ${at}.`)
    await userEvent.click(box('Parent company').getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('NEW HOLDINGS DAC')).toBeInTheDocument()
    expect(box('Parent company').getByRole('alert')).toHaveTextContent(`No usable answer came back. Something went wrong (500). Try again. What you see is the check of ${at}.`)
    expect(screen.queryByText(/Companies House checked|Parent company found/)).not.toBeInTheDocument()
  })

  it('says nothing about an older read that comes in after a later try', async () => {
    let read: (r: Response) => void = () => {}
    let tries = 0
    let slow = false
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => (slow ? new Promise<Response>((done) => { read = done }) : json(200, { ...confirmed, parent })),
      [`POST ${S}/s1/company/check?step=1`]: () => (tries++ ? json(200, { ...confirmed, parent, company: { ...company, status: 'liquidation', retrievedAt: '2026-12-29T12:09:00Z' } }) : new Response('<html>', { status: 504 })),
    })
    renderAt('/suppliers/s1')
    await screen.findByText('HAZEL HOLDINGS DAC')
    slow = true
    const again = () => within(screen.getByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' })
    await userEvent.click(again())
    await screen.findByText(/No usable answer came back/)
    await userEvent.click(again())
    expect(await screen.findByText('Companies House checked. Status: In liquidation.')).toHaveAttribute('role', 'status')
    await act(async () => read(json(200, { ...confirmed, parent, company: { ...company, retrievedAt: '2026-12-29T12:05:00Z' } })))
    expect(screen.getByText('Companies House checked. Status: In liquidation.')).toBeInTheDocument()
    expect(screen.getByText('In liquidation')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not put the failure of a later try beside a company confirmed meanwhile', async () => {
    let read: (r: Response) => void = () => {}
    let tries = 0
    let slow = false
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => (slow ? new Promise<Response>((done) => { read = done }) : json(200, { ...confirmed, parent })),
      [`POST ${S}/s1/company/check?step=1`]: () => (tries++ ? json(429, { error: 'Too many lookups.' }) : new Response('<html>', { status: 504 })),
    })
    renderAt('/suppliers/s1')
    await screen.findByText('HAZEL HOLDINGS DAC')
    slow = true
    const again = () => within(screen.getByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' })
    await userEvent.click(again())
    await screen.findByText(/No usable answer came back/)
    await userEvent.click(again())
    expect(await screen.findByText('Not checked. Too many lookups.')).toBeInTheDocument()
    await act(async () => read(json(200, { ...confirmed, step: 3, parent, company: { ...company, number: 'SC012345', legalName: 'OTHER LIMITED' } })))
    expect(screen.getByText('Confirmed as OTHER LIMITED, SC012345.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps saying "not checked" when a register did not answer, also when someone else checked it meanwhile', async () => {
    let now = { ...confirmed, parent } as SupplierView
    const later = '2026-12-29T12:05:00Z'
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, now),
      [`POST ${S}/s1/company/check?step=1`]: () => { now = { ...now, company: { ...company, status: 'liquidation', retrievedAt: later } }; return json(503, { error: 'Companies House did not answer.' }) },
      [`POST ${S}/s1/parent?step=1`]: () => { now = { ...now, parent: { ...parent, name: 'NEW HOLDINGS DAC', retrievedAt: later } as SupplierView['parent'] }; return json(503, { error: 'GLEIF did not answer.' }) },
    })
    renderAt('/suppliers/s1')
    const box = (name: string) => within(screen.getByRole('region', { name }))
    await screen.findByText('HAZEL HOLDINGS DAC')
    await userEvent.click(box('Registered company').getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('In liquidation')).toBeInTheDocument()
    expect(screen.getByText(/Not checked\. Companies House did not answer/)).toBeInTheDocument()
    await userEvent.click(box('Parent company').getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('NEW HOLDINGS DAC')).toBeInTheDocument()
    expect(screen.getByText(/Not checked\. GLEIF did not answer/)).toBeInTheDocument()
  })

  it('does not let the late end of one try take away what went wrong with the next', async () => {
    const reads: ((r: Response) => void)[] = []
    let slow = false
    const tries: Record<string, number> = {}
    const fail = (what: string) => () => {
      tries[what] = (tries[what] ?? 0) + 1
      return tries[what] === 1 ? new Response('<html>', { status: 504 }) : json(429, { error: `Too many, ${what}.` })
    }
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => (slow ? new Promise<Response>((done) => { reads.push(done) }) : json(200, { ...confirmed, parent })),
      [`POST ${S}/s1/company/check?step=1`]: fail('company'), [`POST ${S}/s1/parent?step=1`]: fail('parent'),
    })
    renderAt('/suppliers/s1')
    const again = (name: string) => within(screen.getByRole('region', { name })).getByRole('button', { name: 'Check again' })
    await screen.findByText('HAZEL HOLDINGS DAC')
    slow = true
    for (const [box, what] of [['Registered company', 'company'], ['Parent company', 'parent']]) {
      await userEvent.click(again(box))
      await waitFor(() => expect(again(box)).toBeInTheDocument())
      await userEvent.click(again(box))
      expect(await screen.findByText(new RegExp(`Too many, ${what}`))).toBeInTheDocument()
    }
    const later = '2026-12-29T12:05:00Z'
    await act(async () => reads.forEach((done) => done(json(200, { ...confirmed, company: { ...company, retrievedAt: later }, parent: { ...parent, retrievedAt: later } }))))
    expect(reads).toHaveLength(2)
    expect(screen.getByText(/Too many, company/)).toBeInTheDocument()
    expect(screen.getByText(/Too many, parent/)).toBeInTheDocument()
  })

  it('does not put a failed check of the earlier company beside the one confirmed since', async () => {
    let now = { ...confirmed, parent }
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, now),
      [`POST ${S}/s1/company/check?step=1`]: () => { now = { ...now, step: 3, company: { ...company, number: 'SC012345', legalName: 'OTHER LIMITED' } }; return json(503, { error: 'Companies House did not answer.' }) },
    })
    renderAt('/suppliers/s1')
    await screen.findByText('HAZEL HOLDINGS DAC')
    await userEvent.click(within(screen.getByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('Confirmed as OTHER LIMITED, SC012345.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(/Not checked/)).not.toBeInTheDocument())
  })

  it('keeps a known parent when asking again fails', async () => {
    fakeApi(['Analyst'], { [`GET ${S}/s1`]: () => json(200, { ...confirmed, parent }), [`POST ${S}/s1/parent?step=1`]: () => json(503, { error: 'GLEIF did not answer. Try again later.' }) })
    renderAt('/suppliers/s1')
    const box = await screen.findByRole('region', { name: 'Parent company' })
    await userEvent.click(within(box).getByRole('button', { name: 'Check again' }))
    expect(await within(box).findByRole('alert')).toHaveTextContent('Not checked. GLEIF did not answer.')
    expect(box).toHaveTextContent('HAZEL HOLDINGS DAC')
  })

  it.each([
    [{ outcome: 'NoRecord', lei: null, leiStatus: null, kind: null, parentLei: null, name: null, country: null }, /GLEIF has no record with this company number\..* may still have a parent/],
    [{ kind: 'Direct' }, /Direct parentHAZEL HOLDINGS DAC/],
  ])('words each answer about the parent as what it is (%#)', async (change, words) => {
    fakeApi(['Viewer'], { [`GET ${S}/s1`]: () => json(200, { ...confirmed, parent: { ...parent, ...change } }) })
    renderAt('/suppliers/s1')
    const box = await screen.findByRole('region', { name: 'Parent company' })
    expect(box).toHaveTextContent(words)
    expect(box).not.toHaveTextContent(/GLEIF names no parent|Top parent|Not checked/)
  })

  it('says it when the register has no such company, which is an answer', async () => {
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, bare), [search]: () => json(200, hits),
      [`PUT ${S}/s1/company`]: () => json(422, { error: 'Companies House has no company with the number 01234567. Nothing was confirmed.' }),
    })
    renderAt('/suppliers/s1')
    await userEvent.click(await screen.findByRole('button', { name: /HAZEL KNITWEAR LIMITED, 01234567/ }))
    expect((await screen.findByRole('alert')).textContent).toBe('Companies House has no company with the number 01234567. Nothing was confirmed.')
    expect(screen.getByText(/^Not confirmed/)).toBeInTheDocument()
  })

  it('never shows the answer about one supplier on the page of another', async () => {
    let answer: (r: Response) => void = () => {}
    fakeApi(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, { ...confirmed, parent }), [`GET ${S}/s2`]: () => json(200, { ...confirmed, id: 's2', name: 'Moss', company: { ...company, legalName: 'MOSS LIMITED' }, parent }),
      [`POST ${S}/s1/company/check?step=1`]: () => new Promise<Response>((done) => { answer = done }),
    })
    const Jump = () => { const go = useNavigate(); return <button type="button" onClick={() => void go('/suppliers/s2')}>Jump</button> }
    render(<MemoryRouter initialEntries={['/suppliers/s1']}><SessionProvider><App /><Jump /></SessionProvider></MemoryRouter>)
    await userEvent.click(within(await screen.findByRole('region', { name: 'Registered company' })).getByRole('button', { name: 'Check again' }))
    await userEvent.click(screen.getByRole('button', { name: 'Jump' }))
    expect(await screen.findByText('Confirmed as MOSS LIMITED, 01234567.')).toBeInTheDocument()
    await act(async () => answer(json(200, { ...confirmed, step: 9, parent })))
    expect(screen.getByText('Confirmed as MOSS LIMITED, 01234567.')).toBeInTheDocument()
  })

  it.each([['/suppliers', 500, /No suppliers yet/], ['/suppliers/s1', 404, /Not confirmed yet/]])('says so when %s cannot be loaded', async (path, status, never) => {
    fakeApi(['Analyst'], { [`GET /api/v1${path}`]: () => json(status) })
    renderAt(path)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText(never)).not.toBeInTheDocument()
  })

  it('only shows a viewer what is there, and asks nothing', async () => {
    const asked = fakeApi(['Viewer'], { [`GET ${S}/s1`]: () => json(200, confirmed) })
    renderAt('/suppliers/s1')
    const box = await screen.findByRole('region', { name: 'Parent company' })
    expect(box).toHaveTextContent('Not checkedNobody has looked this up yet.')
    expect(screen.queryByRole('button', { name: /Check again|Try again|wrong company/ })).not.toBeInTheDocument()
    expect(asked.every((a) => a.startsWith('GET'))).toBe(true)
  })

  it('has no suggestions for a viewer before the company is confirmed', async () => {
    fakeApi(['Viewer'], { [`GET ${S}/s1`]: () => json(200, bare) })
    renderAt('/suppliers/s1')
    expect(await screen.findByText('An analyst or admin can look it up and confirm the company.')).toBeInTheDocument()
  })
})

it('takes the newest of each register within one decision, and the newest decision', () => {
  const v = (step: number, checked: string, found: string | null) =>
    ({ ...bare, step, company: { ...company, retrievedAt: checked }, parent: found ? { ...parent, retrievedAt: found } : null }) as SupplierView
  const [t1, t2] = ['2026-12-29T12:00:00.1231+00:00', '2026-12-29T12:00:00.1239+00:00']
  expect(newest(v(1, t2, null), v(1, t1, t1))).toEqual(v(1, t2, t1))
  expect(newest(v(1, t1, t2), v(1, t2, null))).toEqual(v(1, t2, t2))
  expect(newest(v(1, t1, t2), v(3, t1, null))).toEqual(v(3, t1, null)) // another company: nothing of the first stays
  expect(newest(v(3, t1, null), v(1, t2, t2))).toEqual(v(3, t1, null))
})

it('puts the registers\' codes in plain words, also ones it does not know', () => {
  expect([statusText('active'), statusText('liquidation'), statusText(null), statusText('some-new_code')]).toEqual(['Active', 'In liquidation', 'Not given', 'Some new code'])
  expect([statusTone('active'), statusTone('active', 'active-proposal-to-strike-off'), statusTone('dissolved'), statusTone(null)]).toEqual(['tone-ok', 'tone-warn', 'tone-bad', ''])
  expect([statusText('closed', 'some-new_detail'), statusText('dissolved', 'petition-to-restore-dissolved')]).toEqual(['Closed, some new detail', 'Dissolved, someone has asked to restore it'])
  expect([leiNote('ISSUED'), leiNote('PENDING_TRANSFER'), leiNote(null), leiNote('LAPSED'), leiNote('RETIRED')]).toEqual(['', '', '', ', not renewed, so it may be out of date', ', which GLEIF marks as retired, so it may be out of date'])
  expect(noParentReason('NATURAL_PERSONS')).toMatch(/controlled by people/)
  expect(noParentReason('NON_PUBLIC')).toMatch(/may have a parent/)
  expect(noParentReason('SOMETHING_NEW')).toBe('Reason given: Something new.')
})
