import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startCheck } from './api/checks'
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
    const h = routes[key]
    if (!h) throw new Error(`Unexpected request ${key}`)
    return h(init)
  })
  vi.stubGlobal('fetch', f)
  return f
}

const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>)

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const report = { id: 'r1', title: 'Sustainability report', year: 2025, pages: 71, fileHash: 'ab'.repeat(32), uploadedAt: '2026-12-20T10:00:00Z' }
const company = { id: 'c1', name: 'Tesco PLC', registryNumber: null, sector: null, country: null, reports: [report] }
const check = (state: string, extra: object = {}) => ({
  id: 'k1', reportId: 'r1', state, startedAt: '2026-12-20T20:00:00Z', completedAt: null, failureReason: null,
  modelId: 'm', promptVersion: 'p', ruleSetVersions: [], replayHash: null, claims: [], ...extra,
})
const claim = (verdict: string) => ({ page: 1, quote: 'q', claim: 'c', claimType: 'Target', factLabel: 'Observed', verdict, reason: 'r', evidence: [], rules: [] })

describe('checks', () => {
  it('starts a check from a picked company and report, then follows it to the end', async () => {
    let state = 'Queued'
    fakeApi(['Analyst'], {
      'GET /api/v1/companies': () => json(200, [{ id: 'c1', name: 'Tesco PLC', sector: null, country: null, reports: 1 }]),
      'GET /api/v1/companies/c1': () => json(200, company),
      'POST /api/v1/reports/r1/checks': () => json(202, check('Queued')),
      'GET /api/v1/checks/k1': () => json(200, state === 'ReadyForSignOff'
        ? check(state, { replayHash: 'f'.repeat(64), claims: [claim('Supported'), claim('Supported'), claim('InsufficientEvidence')] })
        : check(state)),
    })
    renderAt('/checks')
    const form = await screen.findByRole('region', { name: 'Start a check' })
    await userEvent.click(within(form).getByRole('combobox', { name: 'Company' }))
    await userEvent.click(screen.getByRole('option', { name: 'Tesco PLC' }))
    await userEvent.click(await within(form).findByRole('combobox', { name: 'Report' }))
    await userEvent.click(screen.getByRole('option', { name: 'Sustainability report (2025, 71 pages)' }))
    await userEvent.click(within(form).getByRole('button', { name: 'Start check' }))

    expect(await screen.findByRole('heading', { name: 'Claim Check' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Progress' })).getByRole('status')).toHaveTextContent('Waiting to start')

    state = 'Extracting'
    expect(await screen.findByText('Claude is reading the report', { selector: '.status' }, { timeout: 4000 })).toBeInTheDocument()
    expect(document.querySelector('.progress-status .working-mark')).not.toBeNull() // turning star while a step runs
    state = 'ReadyForSignOff'
    expect(await screen.findByText('3 claims', {}, { timeout: 4000 })).toBeInTheDocument()
    const tally = screen.getByRole('list', { name: 'Verdicts' })
    expect(within(tally).getByText('Supported').previousSibling).toHaveTextContent('2')
    expect(within(tally).getByText('Not enough evidence').previousSibling).toHaveTextContent('1')
  }, 12000)

  it('uses the live event stream when the browser has one', async () => {
    const sources: FakeSource[] = []
    class FakeSource {
      listeners: Record<string, (e: MessageEvent<string>) => void> = {}
      closed = false
      url: string
      constructor(url: string) { this.url = url; sources.push(this) }
      addEventListener(type: string, fn: (e: MessageEvent<string>) => void) { this.listeners[type] = fn }
      close() { this.closed = true }
      send(p: object) { this.listeners.progress?.({ data: JSON.stringify(p) } as MessageEvent<string>) }
    }
    vi.stubGlobal('EventSource', FakeSource)
    let ready = false
    fakeApi(['Viewer'], {
      'GET /api/v1/checks/k1': () => json(200, ready ? check('ReadyForSignOff', { claims: [claim('Contradicted')] }) : check('Queued')),
    })
    renderAt('/checks/k1')
    await screen.findByRole('heading', { name: 'Claim Check' })
    const source = sources.at(-1)!
    expect(source.url).toBe('/api/v1/checks/k1/events')

    act(() => source.send({ id: 'k1', state: 'Scoring', failureReason: null, replayHash: null, finished: false }))
    expect(within(screen.getByRole('region', { name: 'Progress' })).getByRole('status')).toHaveTextContent('Checking the claims')

    ready = true
    act(() => source.send({ id: 'k1', state: 'ReadyForSignOff', failureReason: null, replayHash: 'f'.repeat(64), finished: true }))
    expect(await screen.findByText('1 claims')).toBeInTheDocument()
    expect(source.closed).toBe(true)
  })

  it('opens the live stream again when the browser has given up on it', async () => {
    const sources: FakeSource[] = []
    class FakeSource extends EventTarget {
      static readonly CLOSED = 2
      readyState = 0
      constructor() { super(); sources.push(this) }
      close() { this.readyState = 2 }
      fail(state: number) { this.readyState = state; this.dispatchEvent(new Event('error')) }
    }
    vi.stubGlobal('EventSource', FakeSource)
    let answer = 200
    fakeApi(['Viewer'], { 'GET /api/v1/checks/k1': () => (answer === 200 ? json(200, check('Queued')) : json(answer, {})) })
    renderAt('/checks/k1')
    await screen.findByRole('heading', { name: 'Claim Check' })
    vi.useFakeTimers()
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
    const before = sources.length
    act(() => sources.at(-1)!.fail(0)) // the browser is already trying again itself
    await wait(60_000)
    expect(sources).toHaveLength(before)
    answer = 502
    act(() => sources.at(-1)!.fail(2)) // the server answered with an error, so the browser stopped
    await wait(20_000)
    expect(sources).toHaveLength(before)
    answer = 200 // the server is back
    await wait(6_000)
    expect(sources).toHaveLength(before + 1)
    answer = 403 // no access any more: no use in asking again
    act(() => sources.at(-1)!.fail(2))
    await wait(6_000)
    answer = 200
    await wait(60_000)
    expect(sources).toHaveLength(before + 1)
    vi.useRealTimers()
  })

  // What the server says when the browser has given up on the live stream.
  async function streamLost(then: () => Response) {
    const sources: EventTarget[] = []
    vi.stubGlobal('EventSource', class extends EventTarget {
      static readonly CLOSED = 2
      readyState = 0
      constructor() { super(); sources.push(this) }
      close() { this.readyState = 2 }
    })
    let me = 200
    let answer = () => json(200, check('Queued'))
    const f = fakeApi(['Viewer'], { 'GET /api/v1/checks/k1': () => answer() })
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => (url === '/api/v1/me' && me !== 200 ? Promise.resolve(json(me, {})) : f(url, init)))
    renderAt('/checks/k1')
    await screen.findByRole('heading', { name: 'Claim Check' })
    const opened = sources.length
    vi.useFakeTimers()
    answer = () => { const res = then(); if (res.status === 401) me = 401; return res }
    act(() => { Object.assign(sources.at(-1)!, { readyState: 2 }).dispatchEvent(new Event('error')) })
    await act(() => vi.advanceTimersByTimeAsync(5_500))
    return { since: () => sources.length - opened, answers: (next: () => Response) => { answer = next }, wait: (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms)) }
  }

  it('asks again when the answer about a running check is cut off', async () => {
    const cut = () => new Response(new ReadableStream({ start: (c) => { c.enqueue(new TextEncoder().encode('{"id":')); c.error(new TypeError('cut off')) } }), { status: 200 })
    const stream = await streamLost(cut)
    expect(stream.since()).toBe(0)
    stream.answers(() => new Response('{"id":"k1","sta', { status: 200 })) // cut off, but ended like a whole one
    await stream.wait(5_500)
    expect(stream.since()).toBe(0)
    stream.answers(() => new Response('', { status: 200 })) // cut off before it began
    await stream.wait(5_500)
    expect(stream.since()).toBe(0)
    stream.answers(() => json(200, check('Scoring')))
    await stream.wait(5_500)
    expect(stream.since()).toBe(1)
  })

  it('asks to sign in when the session ends while a check runs', async () => {
    const stream = await streamLost(() => json(401, {}))
    vi.useRealTimers()
    expect(await screen.findByRole('button', { name: /sign in|continue/i })).toBeInTheDocument()
    expect(stream.since()).toBe(0)
  })

  it('asks to sign in when the result cannot be loaded because the session has ended', async () => {
    const sources: EventTarget[] = []
    vi.stubGlobal('EventSource', class extends EventTarget { constructor() { super(); sources.push(this) } close() {} })
    let status = 200
    const f = fakeApi(['Viewer'], { 'GET /api/v1/checks/k1': () => json(status, status === 200 ? check('Queued') : {}) })
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => (url === '/api/v1/me' && status !== 200 ? Promise.resolve(json(status, {})) : f(url, init)))
    renderAt('/checks/k1')
    await screen.findByRole('heading', { name: 'Claim Check' })
    status = 401 // signed out in another tab, while the stream goes on
    act(() => { sources.at(-1)!.dispatchEvent(new MessageEvent('progress', { data: JSON.stringify({ id: 'k1', state: 'ReadyForSignOff', failureReason: null, replayHash: 'h', finished: true }) })) })
    expect(await screen.findByRole('button', { name: /sign in|continue/i })).toBeInTheDocument()
  })

  it('without a live stream it asks again and again, but not after a final answer', async () => {
    vi.stubGlobal('EventSource', undefined)
    let status = 200
    const f = fakeApi(['Viewer'], { 'GET /api/v1/checks/k1': () => json(status, status === 200 ? check('Queued') : {}) })
    renderAt('/checks/k1')
    await screen.findByRole('heading', { name: 'Claim Check' })
    const asked = () => f.mock.calls.filter(([url]) => url === '/api/v1/checks/k1').length
    let before = asked()
    await vi.waitFor(() => expect(asked()).toBeGreaterThan(before), 3000)
    status = 403
    await act(() => new Promise((r) => { setTimeout(r, 2500) }))
    before = asked()
    await act(() => new Promise((r) => { setTimeout(r, 2500) }))
    expect(asked()).toBe(before)
    expect(screen.getByRole('alert')).toHaveTextContent('You do not have access to this.')
    status = 200
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await vi.waitFor(() => expect(asked()).toBeGreaterThan(before + 2), 5000) // followed again
  }, 15_000)

  it('does not invite doing something twice when only the answer to it was cut off', async () => {
    fakeApi(['Analyst'], {})
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{"id":', { status: 202 })))
    expect(await startCheck('r1')).toMatchObject({ ok: false, error: expect.stringContaining('Reload the page') })
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 202 })))
    expect(await startCheck('r1')).toMatchObject({ ok: false, error: expect.stringContaining('Reload the page') })
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 204 })))
    expect(await startCheck('r1')).toMatchObject({ ok: true })
  })

  it('opens no stream for a check that finished meanwhile', async () => {
    const stream = await streamLost(() => json(200, check('ReadyForSignOff', { completedAt: '2026-12-20T20:05:00Z' })))
    await stream.wait(10_000)
    expect(stream.since()).toBe(0)
  })

  it('shows why a check failed and lets an analyst retry it', async () => {
    let retried = false
    fakeApi(['Analyst'], {
      'GET /api/v1/checks/k1': () => json(200, retried ? check('Queued') : check('Failed', { failureReason: 'Claude is not set up yet.' })),
      'POST /api/v1/checks/k1/retry': () => { retried = true; return json(202, check('Queued')) },
    })
    renderAt('/checks/k1')
    expect(await screen.findByRole('alert')).toHaveTextContent('Claude is not set up yet.')
    await userEvent.click(screen.getByRole('button', { name: 'Retry the check' }))
    expect(await screen.findByText('Waiting to start', { selector: '.status' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('marks the step a failed check stopped at', async () => {
    fakeApi(['Viewer'], { 'GET /api/v1/checks/k1': () => json(200, check('Failed', { failureReason: 'Stopped.', failedStep: 'Scoring' })) })
    renderAt('/checks/k1')
    const steps = within(await screen.findByRole('region', { name: 'Progress' })).getAllByRole('listitem')
    expect(steps.map((s) => s.className)).toEqual(['step done', 'step done', 'step failed', 'step todo', 'step todo', 'step todo'])
    expect(steps[2]).toHaveTextContent('Checking the claims · stopped here')
  })

  it('lists every past check, for viewers too', async () => {
    fakeApi(['Viewer'], {
      'GET /api/v1/companies': () => json(200, []),
      'GET /api/v1/checks': () => json(200, [
        { checkId: 'k1', companyId: 'c1', company: 'Tesco PLC', report: 'Annual report', year: 2025, state: 'SignedOff', startedAt: '2026-12-20T10:00:00Z', claims: 80 },
        { checkId: 'k2', companyId: 'c1', company: 'Tesco PLC', report: 'Annual report', year: 2026, state: 'Failed', startedAt: '2026-12-21T10:00:00Z', claims: 0 },
      ]),
    })
    renderAt('/checks')
    const table = await screen.findByRole('table', { name: 'All checks' })
    const links = within(table).getAllByRole('link', { name: /Annual report/ })
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/checks/k2', '/checks/k1']) // newest first
    expect(within(table).getByText('Signed off')).toBeInTheDocument()
  })

  it('viewers can follow a check but not retry or start one', async () => {
    fakeApi(['Viewer'], { 'GET /api/v1/checks/k1': () => json(200, check('Failed', { failureReason: 'Stopped.' })) })
    renderAt('/checks/k1')
    expect(await screen.findByRole('alert')).toHaveTextContent('Stopped.')
    expect(screen.queryByRole('button', { name: 'Retry the check' })).not.toBeInTheDocument()
  })

  it('starts a check from the company page and shows the daily limit when it is reached', async () => {
    fakeApi(['Analyst'], {
      'GET /api/v1/companies': () => json(200, []),
      'GET /api/v1/companies/c1': () => json(200, company),
      'GET /api/v1/reports/r1/checks': () => json(200, [check('ReadyForSignOff')]),
      'POST /api/v1/reports/r1/checks': () => json(429, { error: 'You have started the most checks allowed today. Try again tomorrow.' }),
    })
    renderAt('/companies/c1')
    const row = (await screen.findByText('Sustainability report')).closest('tr')!
    expect(await within(row).findByRole('link', { name: 'Ready' })).toHaveAttribute('href', '/checks/k1')
    await userEvent.click(within(row).getByRole('button', { name: 'Check again' }))
    expect(await within(row).findByRole('alert')).toHaveTextContent('most checks allowed today')
  })

  it('tells someone with no companies where to start', async () => {
    fakeApi(['Admin'], { 'GET /api/v1/companies': () => json(200, []) })
    renderAt('/checks')
    expect(await screen.findByText(/No companies yet\./, { selector: '.empty' })).toBeInTheDocument()
  })
})
