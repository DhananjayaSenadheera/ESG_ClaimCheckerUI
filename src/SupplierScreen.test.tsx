import { StrictMode } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { TESTS, gapText, type Gap, type ScreenResult, type ScreenView, type TestResult } from './api/supplierScreen'
import { SessionProvider } from './auth/SessionProvider'

type Handler = (init?: RequestInit) => Response | Promise<Response>
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const sent = (init?: RequestInit) => JSON.parse(String(init?.body))

const at = '2026-12-29T12:00:00Z'
const supplier = {
  id: 's1', name: 'Hazel', step: 1,
  company: { number: '01234567', confirmedBy: 'me@example.test', confirmedAt: at, legalName: 'HAZEL KNITWEAR LIMITED', status: 'active', statusDetail: null, type: 'ltd', incorporatedOn: null, ceasedOn: null, address: null, retrievedAt: at },
  parent: { outcome: 'NoRecord', lei: null, leiStatus: null, kind: null, parentLei: null, name: null, country: null, reason: null, retrievedAt: at },
}
const S = '/api/v1/suppliers', P = `${S}/s1/screen`
const test = (name: (typeof TESTS)[number], more: Partial<TestResult> = {}): TestResult => ({
  test: name, state: 'NoRecordFound', waiting: 0, gaps: [], names: ['HAZEL KNITWEAR', 'Hazel'], records: [], noLongerListed: [],
  sources: [{ name: `Source of ${name}`, fileHash: null, lookedAt: at, dataTo: null, byHand: false }], ...more,
})
const record = (key: string, title: string) => ({ key, title, why: 'FoundBySearch' as const, url: `https://www.asa.org.uk/rulings/${key}.html`, date: '28 November 2023', facts: [{ label: 'Outcome', value: 'Upheld' }] })
const result: ScreenResult = {
  version: 'screen-v1', companyNumber: '01234567', legalName: 'HAZEL KNITWEAR LIMITED', parentName: null, copyDays: 30, rules: [], tests: [
    test('Sbti', { state: 'NotChecked', gaps: [{ kind: 'NoCopy', about: 'Science Based Targets' }], sources: [{ name: 'Science Based Targets', fileHash: null, lookedAt: null, dataTo: null, byHand: false }] }),
    test('EuEmissions'), test('UkEmissions'), test('Offsets'),
    test('Asa', { state: 'NotChecked', waiting: 2, records: [{ record: record('one', 'Hazel Ltd'), relation: null }, { record: record('two', 'Hazel Farms'), relation: null }] }),
    test('Cma'),
  ],
}
const empty: ScreenView = { step: 1, names: ['HAZEL KNITWEAR', 'Hazel'], ownNames: false, rules: [], search: null, result: null, seen: null, links: [] }
const looked: ScreenView = { ...empty, search: { step: 1, requestedBy: 'me@example.test', requestedAt: at, parentChecked: true }, result, seen: 'a'.repeat(64) }

function open(roles: string[], routes: Record<string, Handler>, path = '/suppliers/s1') {
  const asked: string[] = []
  const all: Record<string, Handler> = { [`GET ${S}/s1`]: () => json(200, supplier), [`GET ${P}`]: () => json(200, looked), [`GET ${P}/decisions`]: () => json(200, []), ...routes }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(input)}`
    if (key === 'GET /health') return new Response('Healthy')
    if (key === 'GET /api/v1/me') return json(200, { email: 'me@example.test', roles })
    if (key === 'GET /api/v1/companies') return json(200, [])
    asked.push(key)
    const h = all[key]
    if (!h) throw new Error(`Unexpected request ${key}`)
    return h(init)
  }))
  render(<StrictMode><MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter></StrictMode>)
  return asked
}
const row = (table: HTMLElement, name: string | RegExp) => within(within(table).getByText(name).closest('tr')!)
const pick = async (label: string, option: string) => {
  await userEvent.click(screen.getByRole('combobox', { name: label }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}
afterEach(() => vi.unstubAllGlobals())

describe('public records of a supplier', () => {
  it('looks for records only when asked, with the names a person can change', async () => {
    const bodies: unknown[] = []
    const asked = open(['Analyst'], { [`GET ${P}`]: () => json(200, empty), [`POST ${P}`]: (init) => { bodies.push(sent(init)); return json(200, bodies.length > 1 ? { ...looked, names: ['Hazel', 'Hazy'], ownNames: true } : looked) } })
    expect(await screen.findByText(/^Nobody has looked for records yet/)).toBeInTheDocument()
    expect(asked.some((a) => a.startsWith('POST'))).toBe(false)
    expect(screen.queryByRole('region', { name: 'Your decision' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Look for records' }))
    await screen.findByRole('table', { name: 'What the sources say' })
    const names = screen.getByLabelText('Names to search with, one on each line')
    await userEvent.clear(names)
    await userEvent.type(names, 'Hazel{enter} Hazy {enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Look again' }))
    await waitFor(() => expect(names).toHaveValue('Hazel\nHazy'))
    await userEvent.click(screen.getByRole('button', { name: 'Look again' })) // the same names a person wrote stay
    await waitFor(() => expect(bodies).toEqual([{ step: 1, names: null }, { step: 1, names: ['Hazel', 'Hazy'] }, { step: 1, names: ['Hazel', 'Hazy'] }]))
  })

  it('says for each source what was found, why not, when and with which names, and all look alike', async () => {
    open(['Viewer'], { [`GET ${P}`]: () => json(200, { ...looked, result: { ...result, tests: result.tests.map((t) => (t.test === 'Cma' ? { ...t, state: 'RecordFound', records: [{ record: record('c', 'Case of Hazel'), relation: 'Parent' }] } : t)) } }) })
    const table = await screen.findByRole('table', { name: 'What the sources say' })
    expect(within(table).getAllByRole('row')).toHaveLength(7)
    expect(row(table, 'Climate targets (SBTi)').getAllByRole('cell').map((c) => c.textContent)).toEqual(['Climate targets (SBTi)', 'Not checked', 'There is no copy of Science Based Targets yet.', 'HAZEL KNITWEAR, Hazel', 'NeverScience Based Targets'])
    expect(row(table, 'Advertising rulings (ASA)').getAllByRole('cell')[2]).toHaveTextContent('2 possible records wait for an answer.')
    expect(row(table, 'Consumer cases (CMA)').getAllByRole('cell')[2]).toHaveTextContent('About its parent: Case of Hazel.')
    const pills = ['Record found', 'No record found', 'Not checked'].flatMap((s) => within(table).getAllByText(s))
    expect(pills).toHaveLength(6)
    expect(new Set(pills.map((p) => p.className))).toEqual(new Set(['pill']))
  })

  it('lets a person take back a record that this search does not find, but not confirm it', async () => {
    const bodies: unknown[] = []
    const gone = { ...looked, links: [{ test: 'Cma' as const, key: 'old', title: 'Case of Hazel', relation: 'Company' as const, step: 2, decidedBy: 'me@example.test', decidedAt: at }],
      result: { ...result, tests: result.tests.map((t) => (t.test === 'Cma' ? { ...t, state: 'NotChecked' as const, noLongerListed: ['old'] } : t)) } }
    open(['Analyst'], { [`GET ${P}`]: () => json(200, gone), [`PUT ${P}/records`]: (init) => { bodies.push(sent(init)); return json(200, looked) } })
    expect(row(await screen.findByRole('table', { name: 'What the sources say' }), 'Consumer cases (CMA)').getAllByRole('cell')[2]).toHaveTextContent('not found by this search: Case of Hazel.')
    const label = 'What it is about: Case of Hazel (Consumer cases (CMA))'
    await userEvent.click(screen.getByRole('combobox', { name: label }))
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['This company', 'Neither'])
    await userEvent.click(screen.getByRole('option', { name: 'Neither' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 answer' }))
    await waitFor(() => expect(bodies).toEqual([{ step: 1, search: 1, records: [{ test: 'Cma', key: 'old', relation: 'Neither', seen: 2 }] }]))
  })

  it('says when none of the names is part of the registered name', async () => {
    open(['Analyst'], {})
    const names = await screen.findByLabelText('Names to search with, one on each line')
    expect(screen.queryByText(/^None of these names/)).not.toBeInTheDocument()
    await userEvent.clear(names)
    await userEvent.type(names, 'Hazle')
    expect(screen.getByText(/^None of these names is part of the registered name, HAZEL KNITWEAR LIMITED/)).toBeInTheDocument()
  })

  it('wants a new search before a decision when the parent was looked up after the last one', async () => {
    open(['Analyst'], { [`GET ${P}`]: () => json(200, { ...looked, search: { ...looked.search!, parentChecked: false } }) })
    await userEvent.click(await screen.findByRole('radio', { name: 'Look closer' }))
    await userEvent.type(screen.getByLabelText('Why?'), 'Because.')
    expect(screen.getByRole('button', { name: 'Record decision' })).toBeDisabled()
    expect(screen.getByText(/^The parent was looked up after the last search/)).toBeInTheDocument()
    expect(screen.queryByText(/You can still record a decision/)).not.toBeInTheDocument()
  })

  it('lets a viewer read and nothing else', async () => {
    open(['Viewer'], {})
    await screen.findByRole('table', { name: 'Possible records' })
    for (const region of ['Public records', 'Possible records']) {
      expect(within(screen.getByRole('region', { name: region })).queryAllByRole('button').filter((b) => !b.classList.contains('dt-sort'))).toEqual([])
    }
    expect(screen.queryByRole('region', { name: 'Your decision' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Not answered')).toHaveLength(2)
  })

  it('keeps what a person says about each record, and sends only that', async () => {
    let body: unknown
    open(['Analyst'], { [`PUT ${P}/records`]: (init) => { body = sent(init); return json(200, looked) } })
    await screen.findByRole('table', { name: 'Possible records' })
    const save = screen.getByRole('button', { name: 'Save answers' })
    expect(save).toHaveAttribute('aria-disabled', 'true')
    await pick('What it is about: Hazel Ltd (Advertising rulings (ASA))', 'This company')
    expect(screen.getByText('Save your answers about the possible records first.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Set the other 1 to “Neither”' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save 2 answers' }))
    await waitFor(() => expect(body).toEqual({ step: 1, search: 1, records: [{ test: 'Asa', key: 'one', relation: 'Company', seen: 0 }, { test: 'Asa', key: 'two', relation: 'Neither', seen: 0 }] }))
  })

  it('shows what is there now when someone else answered first', async () => {
    let theirs = false
    const now = { ...looked, result: { ...result, tests: result.tests.map((t) => (t.test === 'Asa' ? { ...t, records: t.records.map((r) => ({ ...r, relation: 'Neither' })) } : t)) },
      links: [{ test: 'Asa', key: 'one', title: 'Hazel Ltd', relation: 'Neither', step: 1, decidedBy: 'other@example.test', decidedAt: at }] }
    open(['Analyst'], { [`GET ${P}`]: () => json(200, theirs ? now : looked), [`PUT ${P}/records`]: () => { theirs = true; return json(409, { error: 'Something changed meanwhile.' }) } })
    await screen.findByRole('table', { name: 'Possible records' })
    await pick('What it is about: Hazel Farms (Advertising rulings (ASA))', 'Its parent')
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 answer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something changed meanwhile.')
    expect(await screen.findByText(/^other@example\.test/)).toBeInTheDocument()
  })

  it('never hides a colleague’s newer answer behind one that is not saved', async () => {
    let theirs = false
    const now = { ...looked, result: { ...result, tests: result.tests.map((t) => (t.test === 'Asa' ? { ...t, records: t.records.map((r, i) => (i ? r : { ...r, relation: 'Neither' })) } : t)) },
      links: [{ test: 'Asa', key: 'one', title: 'Hazel Ltd', relation: 'Neither', step: 1, decidedBy: 'other@example.test', decidedAt: at }] }
    const bodies: unknown[] = []
    open(['Analyst'], { [`GET ${P}`]: () => json(200, theirs ? now : looked), [`PUT ${P}/records`]: (init) => { theirs = true; bodies.push(sent(init)); return json(409, { error: 'Something changed meanwhile.' }) } })
    await screen.findByRole('table', { name: 'Possible records' })
    await pick('What it is about: Hazel Ltd (Advertising rulings (ASA))', 'This company')
    await pick('What it is about: Hazel Farms (Advertising rulings (ASA))', 'Its parent')
    await userEvent.click(screen.getByRole('button', { name: 'Save 2 answers' }))
    expect(await screen.findByText(/^other@example\.test/)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'What it is about: Hazel Ltd (Advertising rulings (ASA))' })).toHaveTextContent('Neither')
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 answer' })) // the other one is still mine to save
    await waitFor(() => expect(bodies[1]).toEqual({ step: 1, search: 1, records: [{ test: 'Asa', key: 'two', relation: 'Parent', seen: 0 }] }))
  })

  it('sets only the records that are shown, and answers can be cleared', async () => {
    open(['Analyst'], {})
    await screen.findByRole('table', { name: 'Possible records' })
    await userEvent.type(screen.getByRole('searchbox', { name: 'Filter Record' }), 'Farms')
    await userEvent.click(screen.getByRole('button', { name: 'Set the other 1 shown here to “Neither”' }))
    expect(screen.getByRole('button', { name: 'Save 1 answer' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Look again' })).toBeDisabled() // it would throw the answer away
    await userEvent.click(screen.getByRole('button', { name: 'Clear unsaved answers' }))
    expect(screen.getByRole('button', { name: 'Save answers' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'Look again' })).toBeEnabled()
  })

  it('stays as it is when the parent is found but the records cannot be read again', async () => {
    let asks = 0
    let arrives = () => {}
    const found = new Promise<void>((done) => { arrives = done })
    open(['Analyst'], {
      [`GET ${S}/s1`]: () => json(200, { ...supplier, parent: null }),
      [`POST ${S}/s1/parent?step=1`]: async () => { await found; return json(200, supplier) },
      [`GET ${P}`]: () => (asks++ < 2 ? json(200, looked) : json(500, {})), // the test's strict mode asks twice
    })
    await screen.findByRole('table', { name: 'Possible records' })
    await userEvent.type(screen.getByLabelText('Why?'), 'Half a note')
    const before = asks
    arrives()
    await waitFor(() => expect(asks).toBeGreaterThan(before))
    await waitFor(() => expect(screen.queryByText(/The parent was not looked up yet/)).not.toBeInTheDocument())
    expect(screen.getByRole('table', { name: 'Possible records' })).toBeInTheDocument()
    expect(screen.getByLabelText('Why?')).toHaveValue('Half a note')
  })

  it('asks before a page with something unsaved is left', async () => {
    open(['Analyst'], {})
    const leaves = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    const why = await screen.findByLabelText('Why?')
    expect(leaves()).toBe(true)
    await userEvent.type(why, 'x')
    expect(leaves()).toBe(false)
    await userEvent.clear(why)
    expect(leaves()).toBe(true)
    await userEvent.click(screen.getByRole('radio', { name: 'Look closer' }))
    expect(leaves()).toBe(false)
  })

  it('says when there are too many names', async () => {
    open(['Analyst'], {})
    await screen.findByRole('table', { name: 'What the sources say' })
    await userEvent.type(screen.getByLabelText('Names to search with, one on each line'), '{enter}a{enter}b{enter}c{enter}d{enter}e')
    expect(screen.getByText('These are 7 names. Take out 1.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Look again' })).toBeDisabled()
  })

  it('never shows the records of another company under this one', async () => {
    let company = supplier
    open(['Analyst'], { [`GET ${S}/s1`]: () => json(200, company),
      [`GET ${P}`]: () => { company = { ...supplier, step: 3, company: { ...supplier.company, number: '07654321', legalName: 'MOSS LIMITED' } }; return json(200, { ...looked, step: 3, names: ['Moss'] }) } })
    await screen.findByRole('table', { name: 'What the sources say' })
    expect(screen.getAllByText('MOSS LIMITED').length).toBeGreaterThan(0)
    expect(screen.queryByText('HAZEL KNITWEAR LIMITED')).not.toBeInTheDocument()
  })

  it('keeps the page and the typed names when a search fails', async () => {
    open(['Analyst'], { [`POST ${P}`]: () => json(429, { error: 'Too many lookups at once.' }) })
    await screen.findByRole('table', { name: 'What the sources say' })
    await userEvent.type(screen.getByLabelText('Names to search with, one on each line'), '{enter}Hazy')
    await userEvent.click(screen.getByRole('button', { name: 'Look again' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many lookups at once.')
    expect(screen.getByLabelText('Names to search with, one on each line')).toHaveValue('HAZEL KNITWEAR\nHazel\nHazy')
    expect(screen.getByRole('table', { name: 'What the sources say' })).toBeInTheDocument()
  })
})

describe('the decision', () => {
  const rules = [{ id: 'r1', text: 'We ask for a climate target', test: 'Sbti' as const, fact: 'NotChecked' as const, answer: null }, { id: 'r2', text: 'Makes tobacco products', test: null, fact: null, answer: null }]
  const made = { id: 'd1', step: 1, choice: 'LookCloser', note: 'Ask for the ruling.', decidedBy: 'me@example.test', decidedAt: at, result: { ...result, rules: [rules[0], { ...rules[1], answer: 'No' }] }, seal: 'b'.repeat(64) }

  it('is never suggested or chosen in advance, and is recorded once with the note and answers', async () => {
    let bodies: unknown[] = []
    open(['Analyst'], {
      [`GET ${P}`]: () => json(200, { ...looked, result: { ...result, rules } }),
      [`GET ${P}/decisions`]: () => json(200, bodies.length ? [made] : []),
      [`POST ${P}/decisions`]: (init) => { bodies = [...bodies, sent(init)]; return json(200, made) },
    })
    const mine = within(await screen.findByRole('region', { name: 'Your decision' }))
    const options = mine.getAllByRole('radio')
    expect(options).toHaveLength(3)
    options.forEach((o) => expect(o).not.toBeChecked())
    expect(row(mine.getByRole('table', { name: 'Your rules' }), 'We ask for a climate target').getAllByRole('cell')[1]).toHaveTextContent('Climate targets (SBTi): Not checked')
    const save = mine.getByRole('button', { name: 'Record decision' })
    await userEvent.click(mine.getByRole('radio', { name: 'Look closer' }))
    await userEvent.type(mine.getByLabelText('Why?'), 'Ask for the ruling.')
    expect(save).toBeDisabled()
    await pick('Your answer: Makes tobacco products', 'No')
    await userEvent.dblClick(save)
    const kept = await screen.findByRole('table', { name: 'Decisions so far' })
    expect(bodies).toEqual([{ step: 1, last: 0, seen: 'a'.repeat(64), choice: 'LookCloser', note: 'Ask for the ruling.', answers: { r2: 'No' } }])
    expect(row(kept, 'Ask for the ruling.').getAllByRole('cell')[4]).toHaveTextContent(/^me@example\.test29 Dec 2026/)
    expect(within(kept).getByText('Look closer').className).toBe('')
    options.forEach((o) => expect(o).not.toBeChecked())
  })

  it('is not recorded twice when only the answer was lost, and says so when nobody knows', async () => {
    let kept: unknown[] = [], arrives = true
    const lasts: number[] = []
    const mineToo = { ...made, result }
    open(['Analyst'], { [`GET ${P}/decisions`]: () => json(200, kept), [`POST ${P}/decisions`]: (init) => { lasts.push(sent(init).last); if (arrives) kept = [mineToo]; return json(lasts.length > 3 ? 409 : 502, {}) } })
    const mine = within(await screen.findByRole('region', { name: 'Your decision' }))
    const say = async () => {
      await userEvent.click(mine.getByRole('radio', { name: 'Look closer' }))
      await userEvent.type(mine.getByLabelText('Why?'), 'Ask for the ruling.')
      await userEvent.click(mine.getByRole('button', { name: 'Record decision' }))
    }
    await say()
    expect(await screen.findByRole('table', { name: 'Decisions so far' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await waitFor(() => expect(mine.getByLabelText('Why?')).toHaveValue(''))
    arrives = false
    await say()
    expect(await screen.findByRole('alert')).toHaveTextContent('It may have been recorded: look at “Decisions so far”')
    expect(mine.getByLabelText('Why?')).toHaveValue('Ask for the ruling.')
    kept = [{ ...made, id: 'd2', step: 2, note: 'Someone else’s.' }, mineToo] // it cannot be told from here whose this is
    await userEvent.click(mine.getByRole('button', { name: 'Record decision' }))
    await screen.findByText('Someone else’s.')
    await userEvent.click(mine.getByRole('button', { name: 'Record decision' }))
    await waitFor(() => expect(lasts).toEqual([0, 1, 1, 1])) // the server refuses the later ones if one did arrive
    expect(await screen.findByText(/^Something changed since, and perhaps your decision was recorded/)).toBeInTheDocument()
  })

  it('keeps what was typed when the earlier decisions cannot be read, and reads them again on request', async () => {
    let fails = false
    open(['Analyst'], { [`GET ${P}/decisions`]: () => (fails ? json(500, {}) : json(200, [])), [`POST ${P}/decisions`]: () => { fails = true; return json(503, {}) } })
    const mine = within(await screen.findByRole('region', { name: 'Your decision' }))
    await userEvent.click(mine.getByRole('radio', { name: 'Look closer' }))
    await userEvent.type(mine.getByLabelText('Why?'), 'Ask first.')
    await userEvent.click(mine.getByRole('button', { name: 'Record decision' }))
    await screen.findByText(/^The earlier decisions could not be read/)
    fails = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByText(/^The earlier decisions could not be read/)).not.toBeInTheDocument())
    expect(mine.getByLabelText('Why?')).toHaveValue('Ask first.')
    expect(mine.getByRole('button', { name: 'Record decision' })).toBeEnabled()
  })

  it('stays in sight, with its company, while no company is confirmed', async () => {
    open(['Analyst'], { [`GET ${S}/s1`]: () => json(200, { ...supplier, step: 2, company: null, parent: null }), [`GET ${S}/s1/matches?q=Hazel`]: () => json(200, { companies: [], total: 0, retrievedAt: at }), [`GET ${P}/decisions`]: () => json(200, [made]) })
    expect(within(await screen.findByRole('table', { name: 'Decisions so far' })).getByText('HAZEL KNITWEAR LIMITED')).toBeInTheDocument()
  })

  it('shows what it rests on, and says when that is no longer the same', async () => {
    let same = true
    open(['Viewer'], { [`GET ${P}/decisions`]: () => json(200, [made]), [`POST ${P}/decisions/d1/replay`]: () => json(200, { same, parts: [{ name: 'Sources', same }, { name: 'Decision', same: true }] }) })
    await userEvent.click(await screen.findByRole('button', { name: /^Show what the decision of/ }))
    expect(screen.getByRole('table', { name: 'What the sources said then' })).toBeInTheDocument()
    expect(screen.getByText('Makes tobacco products (your answer: No)')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Check the seal/ }))
    expect(await screen.findByText('The same result again: nothing was changed.')).toBeInTheDocument()
    same = false
    await userEvent.click(screen.getByRole('button', { name: /^Check the seal/ }))
    expect(await screen.findByText('Not the same any more: sources.')).toBeInTheDocument()
  })
})

describe('your rules', () => {
  it('are added and taken out by an analyst, and only read by a viewer', async () => {
    const rule = { id: 'r1', text: 'Makes tobacco products', test: null, createdBy: 'me@example.test', createdAt: at }
    let rules: unknown[] = []
    const bodies: unknown[] = []
    const routes = {
      [`GET ${S}`]: () => json(200, []), 'GET /api/v1/supplier-rules': () => json(200, rules),
      'POST /api/v1/supplier-rules': (init?: RequestInit) => { bodies.push(sent(init)); rules = [rule]; return json(200, rule) },
      'DELETE /api/v1/supplier-rules/r1': () => { rules = []; return json(204) },
    }
    open(['Analyst'], routes, '/suppliers')
    expect(await screen.findByText(/^No rules yet/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Rule'), 'Makes tobacco products')
    await pick('Show it beside', 'Consumer cases (CMA)')
    await userEvent.click(screen.getByRole('button', { name: 'Add rule' }))
    await screen.findByRole('table', { name: 'Rules in use' })
    expect(bodies).toEqual([{ text: 'Makes tobacco products', test: 'Cma' }])
    await userEvent.click(screen.getByRole('button', { name: 'Take out: Makes tobacco products' }))
    expect(await screen.findByText(/^No rules yet/)).toBeInTheDocument()
  })
})

it('never calls a company bad, in any reason it gives', () => {
  const kinds: Gap['kind'][] = ['NoCopy', 'TooOld', 'NoAnswer', 'Unreadable', 'TooMany', 'NoName']
  const words = kinds.flatMap((kind) => [gapText({ kind, about: 'Hazel' }, 30), gapText({ kind, about: null }, 30)])
  words.forEach((w) => { expect(w).toMatch(/^[A-Z].*\.$/); expect(w).not.toMatch(/greenwash|mislead|false|risk|undefined|null/i) })
})
