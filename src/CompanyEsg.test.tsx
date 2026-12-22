import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { SessionProvider } from './auth/SessionProvider'

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// Made-up questions and names: the real ones come from the server.
const q = (key: string, text: string, kind: string, unit: string | null = null) => ({ key, text, kind, unit, note: null })
const form = {
  topics: [
    { key: 'air', name: 'Air', pillar: 'Environment', groups: [{ name: 'Part one', questions: [q('air.a', 'Air is measured', 'YesNo'), q('air.b', 'Clean air share', 'Percent', '%')] }, { name: 'Part two', questions: [q('air.c', 'Air was checked', 'Assurance')] }] },
    { key: 'people', name: 'People', pillar: 'Social', groups: [{ name: 'Part one', questions: [q('people.a', 'Hours of training', 'Number', 'hours')] }] },
  ],
  sureness: [{ value: 'Observed', label: 'Documented' }, { value: 'Assumed', label: 'A guess' }],
  severities: [{ value: 'Minor', label: 'Minor' }, { value: 'Severe', label: 'Severe' }],
}
const score = {
  id: 's2', year: 2025, at: '2026-12-22T10:00:00Z', score: 42, upper: 61, confidence: 70, provisional: false, level: 'Middling', answered: 3, questions: 4,
  heldBackBy: [], pillars: [{ name: 'Environment', score: 40 }], riskyClaims: 0,
  topics: [{ name: 'Air', pillar: 'Environment', score: 40, upper: 60, confidence: 70, parts: [{ name: 'Part one', strength: 'Strong' }, { name: 'Part two', strength: 'No data' }], note: 'A note about air.' }],
  proveFirst: ['People'], improveFirst: ['Air'],
}
const base = { ready: true, industries: [{ value: 'widgets', label: 'Widgets' }], profile: { industry: 'widgets', ownCompany: true, decidedAt: '2026-12-01T00:00:00Z' }, years: [2025], controversies: [] as unknown[], latest: null as unknown, history: [] as unknown[] }

function setup(roles: string[], view: object, routes: Record<string, (init?: RequestInit) => Response> = {}) {
  const state = { view }
  const calls: { key: string; body: unknown }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const key = `${init?.method ?? 'GET'} ${url}`
    if (init?.method && init.method !== 'GET') calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body })
    if (routes[key]) return routes[key](init)
    if (url === '/health') return new Response('Healthy')
    if (key === 'GET /api/v1/me') return json(200, { email: 'me@example.test', roles })
    if (key === 'GET /api/v1/companies') return json(200, [])
    if (key === 'GET /api/v1/companies/c1') return json(200, { id: 'c1', name: 'Acme', registryNumber: null, sector: null, country: null, reports: [] })
    if (key === 'GET /api/v1/company-data/questions') return json(200, form)
    if (key === 'GET /api/v1/companies/c1/esg') return json(200, state.view)
    if (key.startsWith('GET /api/v1/companies/c1/esg/answers')) return json(200, key.endsWith('2025') ? [{ key: 'air.b', value: 30, certainty: 'Observed', source: 'Report, page 2', enteredAt: '2026-12-01T00:00:00Z' }] : [])
    throw new Error(`Unexpected request ${key}`)
  }))
  render(<MemoryRouter initialEntries={['/companies/c1/esg']}><SessionProvider><App /></SessionProvider></MemoryRouter>)
  return { state, calls }
}
const pick = async (name: string | RegExp, option: string) => {
  await userEvent.click(screen.getByRole('combobox', { name }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}
afterEach(() => vi.unstubAllGlobals())

describe('company ESG score', () => {
  it('asks for the industry and the own-company confirmation before anything can be scored', async () => {
    const { state, calls } = setup(['Analyst'], { ...base, profile: null }, { 'PUT /api/v1/companies/c1/esg/profile': () => { state.view = base; return json(204) } })
    expect(await screen.findByText(/It is not an ESG rating/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Work out the score' })).toBeDisabled()
    expect(screen.getByText('Choose the industry first.')).toBeInTheDocument()
    await pick('Industry', 'Widgets')
    await userEvent.click(screen.getByRole('checkbox', { name: /my own company/ }))
    await userEvent.click(within(screen.getByRole('form', { name: 'About the company' })).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Work out the score' })).toBeEnabled())
    expect(calls[0].body).toEqual({ industry: 'widgets', ownCompany: true })
  })

  it('works out a score and shows its range, what is proven, the topics and what to do first', async () => {
    const { state } = setup(['Analyst'], base, {
      'POST /api/v1/companies/c1/esg/scores': () => { state.view = { ...base, latest: score, history: [score] }; return json(200, score) },
      'POST /api/v1/companies/c1/esg/scores/s2/replay': () => json(200, { same: true, parametersChanged: false }),
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Work out the score' }))
    expect(await screen.findByRole('img', { name: 'Score 42, could be up to 61 out of 100' })).toBeInTheDocument()
    expect(screen.getByText('Middling')).toBeInTheDocument()
    expect(screen.getByText(/70% of it is proven, from 3 of 4 questions answered/)).toBeInTheDocument()
    const topics = screen.getByRole('table', { name: 'Score by topic' })
    for (const words of ['40 to 60', 'Part two', 'No data', 'A note about air.']) expect(topics).toHaveTextContent(words)
    expect(within(screen.getByText('Prove first').parentElement!).getByText('People')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Check this score' }))
    expect(await screen.findByText(/the same score/)).toBeInTheDocument()
  })

  it('says why a score is held back, and opens an earlier one', async () => {
    const older = { ...score, id: 's1', score: 12, upper: 12, level: 'Poor' }
    setup(['Viewer'], { ...base, latest: { ...score, upper: null, provisional: true, heldBackBy: ['Something serious is open.'] }, history: [score, older] }, { 'GET /api/v1/companies/c1/esg/scores/s1': () => json(200, older) })
    expect(await screen.findByRole('note')).toHaveTextContent('Something serious is open.')
    expect(screen.getByRole('img', { name: 'Score 42 out of 100' })).toBeInTheDocument()
    expect(screen.queryByText(/It could be up to/)).not.toBeInTheDocument()
    expect(screen.getByText('Provisional')).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('table', { name: 'Scores so far' })).getByRole('button', { name: 'Show' }))
    expect(await screen.findByRole('img', { name: 'Score 12, could be up to 12 out of 100' })).toBeInTheDocument()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show the newest' }))
    expect(await screen.findByRole('note')).toBeInTheDocument()
  })

  it('saves only what changed, across topics, and starts new answers as the least certain', async () => {
    const { calls } = setup(['Analyst'], base, { 'PUT /api/v1/companies/c1/esg/answers': () => json(200, { changed: 3 }) })
    await screen.findByDisplayValue('30')
    await pick('Air is measured', 'Partly')
    await userEvent.clear(screen.getByRole('textbox', { name: 'Clean air share' }))
    await userEvent.click(screen.getByRole('tab', { name: /People/ }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Hours of training' }), '1,250.5')
    await pick('How sure: Hours of training', 'Documented')
    await userEvent.type(screen.getByRole('textbox', { name: 'Source: Hours of training' }), 'HR file')
    expect(screen.getByRole('combobox', { name: 'Year' })).toBeDisabled() // unsaved work is never lost by changing year
    await userEvent.click(screen.getByRole('button', { name: 'Save 3 changes' }))
    expect(await screen.findByText('Saved 3 answers for 2025.')).toBeInTheDocument()
    expect(calls[0].body).toEqual({ year: 2025, answers: [
      { key: 'air.a', value: 0.5, certainty: 'Assumed', source: null },
      { key: 'air.b', value: null, certainty: null, source: null },
      { key: 'people.a', value: 1250.5, certainty: 'Observed', source: 'HR file' },
    ] })
  })

  it('does not send what is not a number, and lists every problem the server finds', async () => {
    const { calls } = setup(['Analyst'], base, { 'PUT /api/v1/companies/c1/esg/answers': () => json(400, { error: 'Nothing was saved: 2 answers need attention.', problems: ['First problem.', 'Second problem.'] }) })
    const share = await screen.findByRole('textbox', { name: 'Clean air share' })
    await userEvent.clear(share)
    await userEvent.type(share, '12,5')
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 change' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('“12,5” is not a number')
    expect(calls).toHaveLength(0)
    await userEvent.clear(share)
    await userEvent.type(share, '12.5%')
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 change' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Second problem.'))
    expect(share).toHaveValue('12.5%') // still there to fix
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(share).toHaveValue('30')
  })

  it('offers the file for the year and uploads it filled in', async () => {
    const { calls } = setup(['Analyst'], base, { 'POST /api/v1/companies/c1/esg/file': () => json(200, { changed: 1 }) })
    expect(await screen.findByRole('link', { name: 'Download as a spreadsheet file' })).toHaveAttribute('href', '/api/v1/companies/c1/esg/file?year=2025')
    await userEvent.upload(screen.getByLabelText(/Filled-in file/), new File(['Key'], 'data.csv', { type: 'text/csv' }))
    await userEvent.click(screen.getByRole('button', { name: 'Upload' }))
    expect(await screen.findByText('Saved 1 answer for 2025.')).toBeInTheDocument()
    expect((calls[0].body as FormData).get('year')).toBe('2025')
  })

  it('records, edits and removes a controversy', async () => {
    const item = { id: 'k1', topic: 'air', severity: 'Severe', title: 'Leak at the plant', date: '2025-03-04', remediatedPercent: 20, source: null }
    const { state, calls } = setup(['Analyst'], base, {
      'POST /api/v1/companies/c1/esg/controversies': () => { state.view = { ...base, controversies: [item] }; return json(200, { id: 'k1' }) },
      'PUT /api/v1/companies/c1/esg/controversies/k1': () => json(200, { id: 'k1' }),
      'DELETE /api/v1/companies/c1/esg/controversies/k1': () => { state.view = base; return json(204) },
    })
    const add = await screen.findByRole('form', { name: 'Add a controversy' })
    await userEvent.type(within(add).getByLabelText('What happened'), 'Leak at the plant')
    await pick('Topic', 'Air')
    await pick('How serious', 'Severe')
    await userEvent.type(within(add).getByLabelText('Date'), '2025-03-04')
    await userEvent.click(within(add).getByRole('button', { name: 'Add' }))
    const table = await screen.findByRole('table', { name: 'Recorded controversies' })
    expect(table).toHaveTextContent('4 Mar 2025')
    await userEvent.click(within(table).getByRole('button', { name: 'Edit' }))
    const put = screen.getByLabelText('Put right, %')
    await userEvent.clear(put)
    await userEvent.type(put, '100')
    await userEvent.click(within(screen.getByRole('form', { name: 'Edit the controversy' })).getByRole('button', { name: 'Save' }))
    await screen.findByRole('form', { name: 'Add a controversy' })
    await userEvent.click(within(screen.getByRole('table', { name: 'Recorded controversies' })).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('None recorded.')).toBeInTheDocument()
    expect(calls.map((c) => (c.body as { remediatedPercent?: number } | undefined)?.remediatedPercent)).toEqual([0, 100, undefined])
  })

  it('lets a viewer read but not change anything, and works before scoring is set up', async () => {
    setup(['Viewer'], { ...base, ready: false, industries: [] })
    expect(await screen.findByText(/Scores are not set up on this server yet/)).toBeInTheDocument()
    expect(await screen.findByText('30%')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Save|Work out|Upload/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
  })
})
