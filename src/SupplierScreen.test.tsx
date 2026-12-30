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
  test: name, state: 'NoRecordFound', waiting: 0, gaps: [], names: ['HAZEL KNITWEAR', 'Hazel'], records: [], noLongerListed: [], informal: [],
  sources: [{ name: `Source of ${name}`, fileHash: null, lookedAt: at, dataTo: null, byHand: false }], ...more,
})
const record = (key: string, title: string) => ({ key, title, why: 'FoundBySearch' as const, url: `https://www.asa.org.uk/rulings/${key}.html`, date: '28 November 2023', facts: [{ label: 'Outcome', value: 'Upheld' }] })
const result: ScreenResult = {
  version: 'screen-v1', companyNumber: '01234567', legalName: 'HAZEL KNITWEAR LIMITED', parentName: null, rules: [], tests: [
    test('Sbti', { state: 'NotChecked', gaps: [{ kind: 'NoCopy', about: 'Science Based Targets' }], sources: [{ name: 'Science Based Targets', fileHash: null, lookedAt: null, dataTo: null, byHand: false }] }),
    test('EuEmissions'), test('UkEmissions'), test('Offsets'),
    test('Asa', { state: 'NotChecked', waiting: 2, records: [{ record: record('one', 'Hazel Ltd'), relation: null }, { record: record('two', 'Hazel Farms'), relation: null }], informal: [{ words: 'Hazel', count: 3 }] }),
    test('Cma'),
  ],
}
const empty: ScreenView = { step: 1, copyDays: 30, names: ['HAZEL KNITWEAR', 'Hazel'], ownNames: false, rules: [], search: null, result: null, seen: null, links: [] }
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
    expect(row(table, 'Advertising rulings (ASA)').getAllByRole('cell')[2]).toHaveTextContent(/2 possible records wait for an answer\..*settled informally \(3 for “Hazel”\)/)
    expect(row(table, 'Consumer cases (CMA)').getAllByRole('cell')[2]).toHaveTextContent('About its parent: Case of Hazel.')
    const pills = ['Record found', 'No record found', 'Not checked'].flatMap((s) => within(table).getAllByText(s))
    expect(pills).toHaveLength(6)
    expect(new Set(pills.map((p) => p.className))).toEqual(new Set(['pill']))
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
    await pick('What it is about: Hazel Ltd', 'This company')
    expect(screen.getByText('Save your answers about the possible records first.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Set the other 1 to “Neither”' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save 2 answers' }))
    await waitFor(() => expect(body).toEqual({ step: 1, records: [{ test: 'Asa', key: 'one', relation: 'Company', seen: 0 }, { test: 'Asa', key: 'two', relation: 'Neither', seen: 0 }] }))
  })

  it('shows what is there now when someone else answered first', async () => {
    let theirs = false
    const now = { ...looked, result: { ...result, tests: result.tests.map((t) => (t.test === 'Asa' ? { ...t, records: t.records.map((r) => ({ ...r, relation: 'Neither' })) } : t)) },
      links: [{ test: 'Asa', key: 'one', title: 'Hazel Ltd', relation: 'Neither', step: 1, decidedBy: 'other@example.test', decidedAt: at }] }
    open(['Analyst'], { [`GET ${P}`]: () => json(200, theirs ? now : looked), [`PUT ${P}/records`]: () => { theirs = true; return json(409, { error: 'Something changed meanwhile.' }) } })
    await screen.findByRole('table', { name: 'Possible records' })
    await pick('What it is about: Hazel Farms', 'Its parent')
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 answer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something changed meanwhile.')
    expect(await screen.findByText(/^other@example\.test/)).toBeInTheDocument()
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
  const made = { id: 'd1', choice: 'LookCloser', note: 'Ask for the ruling.', decidedBy: 'me@example.test', decidedAt: at, result: { ...result, rules: [rules[0], { ...rules[1], answer: 'No' }] }, seal: 'b'.repeat(64) }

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
    expect(bodies).toEqual([{ step: 1, seen: 'a'.repeat(64), choice: 'LookCloser', note: 'Ask for the ruling.', answers: { r2: 'No' } }])
    expect(row(kept, 'Ask for the ruling.').getAllByRole('cell')[3]).toHaveTextContent(/^me@example\.test29 Dec 2026/)
    expect(within(kept).getByText('Look closer').className).toBe('')
    options.forEach((o) => expect(o).not.toBeChecked())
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
