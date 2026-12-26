import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LabelCheckView, LabelClaim } from './api/labels'
import App from './App'
import { SessionProvider } from './auth/SessionProvider'
import real from './labelAnswers.json' // saved from the real server and Claude, for made-up labels
import { boxesOf, piecesOf } from './pages/labelMarks'
import { droppedPicture, forgetPicture, preparePicture } from './pages/labelPicture'

type Handler = (init?: RequestInit) => Response | Promise<Response>
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function fakeApi(routes: Record<string, Handler>, roles = ['Analyst']) {
  const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/health') return new Response('Healthy')
    const key = `${init?.method ?? 'GET'} ${url}`
    if (key === 'GET /api/v1/me' && !routes[key]) return json(200, { email: 'me@example.test', roles })
    const h = routes[key]
    if (!h) throw new Error(`Unexpected request ${key}`)
    return h(init)
  })
  vi.stubGlobal('fetch', f)
  return f
}
const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>)
afterEach(() => { forgetPicture(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks() })

const TEXT = 'Quokka tee\nAn eco-friendly staple.\nMade with 60% recycled cotton.'
const at = (words: string) => ({ start: TEXT.indexOf(words), length: words.length })
const source = { market: 'Eu', title: 'Directive (EU) 2024/825', place: 'Annex, 4a', url: 'https://eur-lex.example/825' }
const claim = (words: string, over: Partial<LabelClaim> = {}): LabelClaim => ({
  answer: 'SayItThisWay', places: [at(words)], sentence: at(words), proof: 'A test report.',
  reasons: [{ code: 'CLO-1', risky: true, title: 'General green words', why: 'Shoppers cannot tell what it means.', reason: 'Too general.', saferWording: 'Say what is better, and by how much.', sources: [source] }], ...over,
})
const answer = {
  note: 'This checks the words only.', rulesVersion: 'clothing-1.0', rulesCheckedOn: '2026-12-24', expertChecked: false, notSure: [], leftOut: 0, notListed: 0,
  claims: [claim('eco-friendly'), claim('60% recycled cotton', { answer: 'DontSayItYet', reasons: [] })],
}
const check = (over: Partial<LabelCheckView> = {}): LabelCheckView => ({
  id: 'k1', kind: 'Text', market: 'Both', state: 'Done', createdAt: '2026-12-24T10:00:00Z', completedAt: '2026-12-24T10:00:03Z', deletedOn: '2027-01-23T10:00:00Z',
  pageAddress: null, text: TEXT, textCut: false, lines: [], answer, problem: null, ...over,
})
const GET = 'GET /api/v1/labels/checks/k1'
const POST = 'POST /api/v1/labels/checks'
const WORDING = 'POST /api/v1/labels/wording'
const SAID = { selector: '[role=status]' }
const noWords = () => json(200, { note: 'Words only.', expertChecked: false, risky: [], needsProof: [] })
const calls = (f: ReturnType<typeof fakeApi>, key: string) => f.mock.calls.filter(([u, i]) => `${i?.method ?? 'GET'} ${String(u)}` === key)

describe('label check', () => {
  it('sends the words, waits, and joins each claim with its answer', async () => {
    let state: LabelCheckView['state'] = 'Queued'
    const f = fakeApi({ [WORDING]: noWords, [POST]: () => json(202, check({ state, answer: null })), [GET]: () => json(200, state === 'Done' ? check() : check({ state, answer: null })) })
    renderAt('/label-check')
    await userEvent.type(await screen.findByLabelText('Words on the label'), 'An eco-friendly staple.')
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    expect(await screen.findByText('Waiting for its turn…', SAID)).toBeInTheDocument()
    expect(JSON.parse(String(calls(f, POST)[0][1]?.body))).toEqual({ text: 'An eco-friendly staple.', market: 'Both' })

    state = 'Done'
    const card = (await screen.findByRole('heading', { name: '“eco-friendly”' }, { timeout: 4000 })).closest('li')!
    expect(within(card).getByText('Say it this way')).toBeInTheDocument()
    expect(within(card).getByText('Say what is better, and by how much.')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: source.title })).toHaveAttribute('href', source.url)
    expect(screen.getByText('Don’t say it yet')).toBeInTheDocument()
    expect(screen.getByText('These rules have not yet been checked by an expert.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Claim 1, go to its answer' }))
    expect(card).toHaveFocus()
    await userEvent.click(within(card).getByRole('button', { name: 'Claim 1, show it on the label' }))
    expect(screen.getByRole('button', { name: 'Claim 1, go to its answer' })).toHaveFocus()
  })

  it('asks for something to check, and shows the server’s own words when it refuses', async () => {
    const f = fakeApi({ [POST]: () => json(422, { error: 'This page could not be opened.' }) })
    renderAt('/label-check')
    await userEvent.click(await screen.findByRole('button', { name: 'Page link' }))
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the link of a product page.')
    expect(calls(f, POST)).toHaveLength(0)
    await userEvent.type(screen.getByLabelText('Link of the product page'), 'https://shop.example/tee')
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    expect(await screen.findByText('This page could not be opened.')).toBeInTheDocument()
    expect(screen.getByLabelText('Link of the product page')).toHaveValue('https://shop.example/tee')
  })

  it('shows risky words while typing, and never an answer to older words', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const waiting: ((r: Response) => void)[] = []
    fakeApi({ [WORDING]: () => new Promise((done) => waiting.push(done)) })
    renderAt('/label-check')
    const box = await screen.findByLabelText('Words on the label')
    const risky = (title: string) => json(200, { note: 'Words only.', expertChecked: false, risky: [{ code: 'C', title, why: '', saferWording: '', count: 1, places: [] }], needsProof: [] })
    fireEvent.change(box, { target: { value: 'eco' } })
    await act(() => vi.advanceTimersByTimeAsync(450))
    fireEvent.change(box, { target: { value: 'carbon neutral' } })
    await act(() => vi.advanceTimersByTimeAsync(450))
    expect(waiting).toHaveLength(2)
    await act(async () => { waiting[1](risky('Newer')); waiting[0](risky('Older')) })
    expect(await screen.findByText('Newer')).toBeInTheDocument()
    expect(screen.queryByText('Older')).not.toBeInTheDocument()
    expect(screen.getByText(/not yet been checked by an expert/)).toBeInTheDocument()
  })

  it('goes on after a lost connection, and stops after three', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let lost = 2
    const f = fakeApi({ [GET]: () => { if (lost-- > 0) throw new TypeError('offline'); return json(200, check({ state: 'Running', answer: null })) } })
    renderAt('/label-check/k1')
    await screen.findByLabelText('Words on the label')
    await act(() => vi.advanceTimersByTimeAsync(4100))
    expect(screen.getByText('Reading the label and checking each claim…', SAID)).toBeInTheDocument()
    lost = 99
    await act(() => vi.advanceTimersByTimeAsync(6100))
    expect(screen.getByText('We lost the connection.')).toBeInTheDocument()
    const asked = calls(f, GET).length
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    expect(calls(f, GET)).toHaveLength(asked)
    lost = 0
    fireEvent.click(screen.getByRole('button', { name: 'Look again' }))
    await waitFor(() => expect(screen.getByText('Reading the label and checking each claim…', SAID)).toBeInTheDocument())
  })

  it('stops asking when the page is left, and after ten minutes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const f = fakeApi({ [GET]: () => json(200, check({ state: 'Running', answer: null })) })
    const page = renderAt('/label-check/k1')
    await screen.findByText('Reading the label and checking each claim…', SAID)
    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000 + 4000))
    expect(screen.getByText(/taking longer than it should/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Look again' }))
    await screen.findByText('Reading the label and checking each claim…', SAID)
    page.unmount()
    const asked = calls(f, GET).length
    await vi.advanceTimersByTimeAsync(10_000)
    expect(calls(f, GET)).toHaveLength(asked)
  })

  it.each([[404, 'This check does not exist, or it was deleted.'], [401, 'Please sign in again.'], [403, 'You do not have access to this.']])('ends at once on %i', async (status, words) => {
    const f = fakeApi({ [GET]: () => json(status) })
    renderAt('/label-check/k1')
    expect(await screen.findByText(words)).toBeInTheDocument()
    expect(calls(f, GET)).toHaveLength(1)
  })

  it('offers to sign in elsewhere when the session has ended, and keeps the words', async () => {
    fakeApi({ [WORDING]: noWords, [POST]: () => json(401) })
    renderAt('/label-check')
    await userEvent.type(await screen.findByLabelText('Words on the label'), 'Green socks')
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Please sign in again.')
    expect(screen.getByLabelText('Words on the label')).toHaveValue('Green socks')
    expect(screen.getByRole('link', { name: 'Sign in in a new tab' })).toHaveAttribute('target', '_blank')
    await userEvent.clear(screen.getByLabelText('Words on the label'))
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    expect(screen.queryByRole('link', { name: 'Sign in in a new tab' })).not.toBeInTheDocument() // another error now
  })

  it('does not stop a new sending when an old check is deleted meanwhile', async () => {
    let answerIt: (r: Response) => void = () => {}
    fakeApi({ [WORDING]: noWords, [GET]: () => json(200, check()), 'DELETE /api/v1/labels/checks/k1': () => new Response(null, { status: 204 }),
      [POST]: () => new Promise((done) => { answerIt = done }), 'GET /api/v1/labels/checks/k2': () => json(200, check({ id: 'k2', market: 'Eu' })) })
    renderAt('/label-check/k1')
    await screen.findByText('Checked for a label sold in the UK and the EU.')
    await userEvent.type(screen.getByLabelText('Words on the label'), 'Green socks')
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete this check' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await screen.findByText('The check was deleted.')).toBeInTheDocument()
    answerIt(json(202, check({ id: 'k2', state: 'Queued', answer: null })))
    expect(await screen.findByText('Checked for a label sold in the EU.')).toBeInTheDocument()
  })

  it('never shows a failed check as done, even with an answer, and never an empty error', async () => {
    fakeApi({ [GET]: () => json(200, check({ state: 'Failed', problem: { code: 'Busy', message: 'Claude is busy.' } })) })
    const page = renderAt('/label-check/k1')
    expect(await screen.findByText('Claude is busy.')).toBeInTheDocument()
    expect(screen.queryByText(/The check is done/)).toBeNull()
    page.unmount()
    fakeApi({ [GET]: () => json(403, { error: '' }) })
    renderAt('/label-check/k1')
    expect(await screen.findByText('You do not have access to this.')).toBeInTheDocument()
  })

  it('says why a check failed', async () => {
    fakeApi({ [GET]: () => json(200, check({ state: 'Failed', answer: null, text: null, problem: { code: 'Busy', message: 'Claude did not answer. Try again later.' } })) })
    renderAt('/label-check/k1')
    expect(await screen.findByText(/Claude did not answer/)).toBeInTheDocument()
  })

  it('never lets an empty or a partial answer look like a good one', async () => {
    fakeApi({ [GET]: () => json(200, check({ kind: 'Page', pageAddress: 'https://shop.example/tee', textCut: true, answer: { ...answer, claims: [], notSure: [{ words: 'bio cotton', place: null }], leftOut: 1, notListed: 2 } })) })
    renderAt('/label-check/k1')
    expect(await screen.findByText(/We could not confirm any claim, but something may be there/)).toBeInTheDocument()
    expect(screen.queryByText(/We found no green claims/)).not.toBeInTheDocument()
    expect(screen.getByText(/Only the first part of this page was read/)).toBeInTheDocument()
    expect(screen.getByText('“bio cotton”')).toBeInTheDocument()
    expect(screen.getByText(/2 more claims did not fit/)).toBeInTheDocument()
    expect(screen.getByText(/1 possible claim left out/)).toBeInTheDocument()
    expect(screen.getByText(/Not everything could be checked/, SAID)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'The label' })).getByText(/Quokka tee/)).toBeInTheDocument()
  })

  it('shows hostile words as words, and links only to https', async () => {
    const text = '<img src=x onerror=alert(1)> eco'
    const bad = claim('eco', { places: [{ start: 29, length: 3 }] })
    bad.reasons = [{ ...bad.reasons[0], sources: [{ ...source, url: 'javascript:alert(1)' }] }]
    fakeApi({ [GET]: () => json(200, check({ text, answer: { ...answer, claims: [bad] } })) })
    renderAt('/label-check/k1')
    await screen.findByRole('heading', { name: '“eco”' })
    expect(document.querySelector('.label-text img')).toBeNull()
    expect(screen.queryByRole('link', { name: source.title })).not.toBeInTheDocument()
  })

  it('lets a viewer read, but not check or delete', async () => {
    fakeApi({ [GET]: () => json(200, check()) }, ['Viewer'])
    renderAt('/label-check/k1')
    await screen.findByRole('heading', { name: '“eco-friendly”' })
    expect(screen.queryByRole('button', { name: 'Check this label' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete this check' })).not.toBeInTheDocument()
  })

  it('deletes only after a second yes', async () => {
    const f = fakeApi({ [GET]: () => json(200, check()), 'DELETE /api/v1/labels/checks/k1': () => new Response(null, { status: 204 }) })
    renderAt('/label-check/k1')
    await userEvent.click(await screen.findByRole('button', { name: 'Delete this check' }))
    expect(calls(f, 'DELETE /api/v1/labels/checks/k1')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(screen.getByRole('button', { name: 'Delete this check' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Delete this check' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await screen.findByText('The check was deleted.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Result' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Label check' })).toHaveFocus()
  })

  it('says why a check could not be deleted, and keeps it', async () => {
    fakeApi({ [GET]: () => json(200, check()), 'DELETE /api/v1/labels/checks/k1': () => json(503, { error: 'Try again in a minute.' }) })
    renderAt('/label-check/k1')
    await userEvent.click(await screen.findByRole('button', { name: 'Delete this check' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await screen.findByText('Try again in a minute.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '“eco-friendly”' })).toBeInTheDocument()
  })

  it.each(['delete', 'send'])('does not pull someone back after a slow %s', async (what) => {
    let done: (r: Response) => void = () => {}
    const slow = () => new Promise<Response>((r) => { done = r })
    const f = fakeApi({ [WORDING]: noWords, [GET]: () => json(200, check()), [POST]: slow, 'DELETE /api/v1/labels/checks/k1': slow, 'GET /api/v1/labels/checks/k2': () => json(200, check({ id: 'k2' })) })
    render(<MemoryRouter initialEntries={['/label-check/k1']}><Link to="/label-check/k2">Other check</Link><SessionProvider><App /></SessionProvider></MemoryRouter>)
    await screen.findByRole('heading', { name: '“eco-friendly”' })
    if (what === 'delete') {
      await userEvent.click(screen.getByRole('button', { name: 'Delete this check' }))
      await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    } else {
      await userEvent.type(screen.getByLabelText('Words on the label'), 'eco')
      await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    }
    await userEvent.click(screen.getByRole('link', { name: 'Other check' }))
    await waitFor(() => expect(calls(f, 'GET /api/v1/labels/checks/k2')).toHaveLength(1))
    await act(async () => done(what === 'delete' ? new Response(null, { status: 204 }) : json(202, check())))
    await screen.findByRole('button', { name: 'Check this label' })
    expect(screen.getByRole('heading', { name: '“eco-friendly”' })).toBeInTheDocument()
    expect(screen.queryByText('The check was deleted.')).not.toBeInTheDocument()
    expect(calls(f, GET)).toHaveLength(1)
  })

  it('refuses a text that is too long, and never cuts it', async () => {
    const f = fakeApi({})
    renderAt('/label-check')
    const box = await screen.findByLabelText('Words on the label')
    fireEvent.change(box, { target: { value: 'a'.repeat(20_001) } })
    expect(box).not.toHaveAttribute('maxlength')
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    expect(screen.getByRole('alert')).toHaveTextContent('This text is too long: 20,001 characters.')
    expect(calls(f, POST)).toHaveLength(0)
  })

  it('tries a failed text again for the same market, which is shown', async () => {
    let failed = true
    const f = fakeApi({ [POST]: () => { failed = false; return json(202, check({ state: 'Queued', answer: null })) },
      [GET]: () => json(200, check(failed ? { market: 'Uk', state: 'Failed', answer: null, problem: { code: 'Busy', message: 'Claude is busy.' } } : { market: 'Uk' })) })
    renderAt('/label-check/k1')
    expect(await screen.findByText('Checked for a label sold in the UK.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: '“eco-friendly”' })).toBeInTheDocument()
    expect(JSON.parse(String(calls(f, POST)[0][1]?.body))).toEqual({ text: TEXT, market: 'Uk' })
  })

  it('lets the newer sending win over a slow Try again', async () => {
    const waiting: ((r: Response) => void)[] = []
    fakeApi({ [WORDING]: noWords, [POST]: () => new Promise((done) => waiting.push(done)), [GET]: () => json(200, check({ state: 'Failed', answer: null })), 'GET /api/v1/labels/checks/k2': () => json(200, check({ id: 'k2', market: 'Eu' })) })
    renderAt('/label-check/k1')
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await userEvent.type(screen.getByLabelText('Words on the label'), 'eco')
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    await act(async () => waiting[0](json(202, check())))
    await act(async () => waiting[1](json(202, check({ id: 'k2' }))))
    expect(await screen.findByText('Checked for a label sold in the EU.')).toBeInTheDocument()
  })

  it('keeps the keyboard’s place when sending fails, and when it looks again', async () => {
    let gone = false
    fakeApi({ [POST]: () => json(503, { error: 'Not now.' }), [GET]: () => gone ? json(404) : json(200, check({ state: 'Failed', answer: null })) })
    const page = renderAt('/label-check/k1')
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Not now.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus()
    page.unmount()
    gone = true
    renderAt('/label-check/k1')
    await userEvent.click(await screen.findByRole('button', { name: 'Look again' }))
    expect(screen.getByRole('heading', { name: 'Label check' })).toHaveFocus()
  })

  it('reads the answers of the real server', async () => {
    fakeApi({ [WORDING]: () => json(200, real.wording), [GET]: () => json(200, real.text) })
    const page = renderAt('/label-check/k1')
    expect(await screen.findByRole('heading', { name: '“An eco-friendly staple.”' })).toBeInTheDocument()
    expect(screen.getAllByText('Don’t say it yet')).toHaveLength(2)
    // Its share is given already, so only the vague claim gets safer words.
    expect(screen.getAllByText(/Safer wording/)).toHaveLength(1)
    expect(screen.getByText(/so you need proof before you print it/)).toBeInTheDocument()
    expect(screen.getByText(/The rules were last checked on 24 Dec 2026/).textContent).not.toMatch(/@|\/r1/)
    await userEvent.type(screen.getByLabelText('Words on the label'), 'eco')
    expect(await screen.findByText(/General green words need a specific fact/, { selector: '.label-instant p' })).toBeInTheDocument()
    page.unmount()

    fakeApi({ [GET]: () => json(200, real.picture) })
    const picture = renderAt('/label-check/k1')
    expect(await screen.findByRole('heading', { name: '“Carbon neutral”' })).toBeInTheDocument()
    expect(boxesOf(real.picture.lines, real.picture.answer.claims as unknown as LabelClaim[]).map((b) => b.starts)).toEqual([[0], [1], [2]])
    picture.unmount()

    fakeApi({ [GET]: () => json(200, real.page) })
    renderAt('/label-check/k1')
    expect(await screen.findByText(/We found no green claims/)).toBeInTheDocument()
  })

  it('speaks of the picture’s own limit when the web server refuses it', async () => {
    fakeApi({ [POST]: () => new Response('<html>', { status: 413 }), [WORDING]: noWords })
    renderAt('/label-check')
    await userEvent.type(await screen.findByLabelText('Words on the label'), 'eco')
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    expect(await screen.findByText('The picture is too large. Send one of at most 5 MB.')).toBeInTheDocument()
  })

  it('copies the safer wording, and says when it could not', async () => {
    const user = userEvent.setup()
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('no'))
    fakeApi({ [GET]: () => json(200, check()) })
    renderAt('/label-check/k1')
    await user.click(await screen.findByRole('button', { name: 'Copy' }))
    expect(write).toHaveBeenCalledWith('Say what is better, and by how much.')
    await user.click(await screen.findByRole('button', { name: 'Copied' }))
    expect(await screen.findByRole('button', { name: 'Not copied' })).toBeInTheDocument()
  })

  it('starts a line after the claim, ends it at its card, and leaves out numbers scrolled out of sight', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('.label-joined')) return rect(100, 100, 1100, 700)
      if (this.matches('[data-pane]')) return rect(100, 100, 500, 400)
      if (this.matches('[data-sheet]')) return rect(110, 110, 480, 900)
      if (this.matches('[data-mark="0"]')) return rect(120, 200, 140, 220)
      if (this.matches('[data-mark="1"]')) return rect(120, 600, 140, 620) // below the pane's edge
      if (this.matches('[data-card]')) return rect(600, 150, 1100, 300)
      return rect(0, 0, 0, 0)
    })
    fakeApi({ [GET]: () => json(200, check()) })
    renderAt('/label-check/k1')
    await waitFor(() => expect(document.querySelectorAll('.flow-dots')).toHaveLength(1))
    // From the sheet's edge, as other words follow, to 9 pixels before the head's point beside the first card.
    expect(document.querySelector('.flow-dots')!.getAttribute('d')).toMatch(/^M 380 110 H 380 C .* 489 78$/)
    expect(document.querySelector('.flow-tip')!.getAttribute('transform')).toBe('translate(498 78) rotate(0) scale(1)')
  })

  it('says that a sending stopped when another check is opened', async () => {
    fakeApi({ [WORDING]: noWords, [GET]: () => json(200, check()), [POST]: (init) => new Promise((_, no) => init!.signal!.addEventListener('abort', () => no(new Error('aborted')))) })
    render(<MemoryRouter initialEntries={['/label-check/k1']}><Link to="/label-check">Leave</Link><SessionProvider><App /></SessionProvider></MemoryRouter>)
    await userEvent.type(await screen.findByLabelText('Words on the label'), 'Green socks')
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    await userEvent.click(screen.getByRole('link', { name: 'Leave' }))
    expect(await screen.findByText(/Sending stopped because you opened a check or tried one again/)).toBeInTheDocument()
    expect(screen.getByLabelText('Words on the label')).toHaveValue('Green socks')
  })

  it('says that a sending stopped when a failed check is tried again', async () => {
    fakeApi({ [WORDING]: noWords, [GET]: () => json(200, check({ state: 'Failed', answer: null })),
      [POST]: (init) => new Promise((_, no) => init!.signal!.addEventListener('abort', () => no(new Error('aborted')))) })
    renderAt('/label-check/k1')
    await screen.findByRole('button', { name: 'Try again' })
    await userEvent.type(screen.getByLabelText('Words on the label'), 'Green socks')
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/Sending stopped because you opened a check or tried one again/)).toBeInTheDocument()
  })

  it('draws a line from each number to its card', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    fakeApi({ [GET]: () => json(200, check()) })
    renderAt('/label-check/k1')
    await waitFor(() => expect(document.querySelectorAll('.flow-dots')).toHaveLength(2))
    expect(document.querySelectorAll('.flow-tip')).toHaveLength(2)
    // Drawn once; after that the mask is gone and the dots only flow.
    // React listens for the prefixed name where, as in jsdom, the plain one is not known.
    document.querySelectorAll('.flow-draw').forEach((x) => { fireEvent.animationEnd(x); fireEvent(x, new Event('webkitAnimationEnd', { bubbles: true })) })
    expect(document.querySelectorAll('.label-lines mask')).toHaveLength(0)
    expect(document.querySelectorAll('.flow-dots')).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Stop the lines' }))
    expect(document.querySelector('.label-lines')).toHaveClass('still')
    expect(screen.getByRole('button', { name: 'Move the lines' })).toHaveFocus()
  })

  it('uncovers nothing when stopped at once, or with motion turned off', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    fakeApi({ [GET]: () => json(200, check()) })
    const page = renderAt('/label-check/k1')
    await waitFor(() => expect(document.querySelectorAll('.label-lines mask')).toHaveLength(2))
    await userEvent.click(screen.getByRole('button', { name: 'Stop the lines' }))
    expect(document.querySelectorAll('.label-lines mask')).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: 'Move the lines' }))
    expect(document.querySelectorAll('.label-lines mask')).toHaveLength(0)
    page.unmount()
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
    renderAt('/label-check/k1')
    await waitFor(() => expect(document.querySelectorAll('.flow-dots')).toHaveLength(2))
    expect(document.querySelectorAll('.label-lines mask')).toHaveLength(0)
  })

  it('keeps the answers when the lines cannot be drawn', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    const measured = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => { throw new Error('no layout') })
    fakeApi({ [GET]: () => json(200, check()) })
    renderAt('/label-check/k1')
    expect(await screen.findByRole('heading', { name: '“eco-friendly”' })).toBeInTheDocument()
    await waitFor(() => expect(measured).toHaveBeenCalled())
    expect(document.querySelectorAll('.label-lines path')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Claim 1, go to its answer' })).toBeInTheDocument()
  })
})

describe('label picture', () => {
  const file = new File(['x'], 'tee.png', { type: 'image/png' })
  /** Stands in for the browser's drawing, which jsdom does not have. */
  function drawing(width: number, height: number, sizes: number[], pixel = [0, 0, 0, 255], other = pixel) {
    const bitmap = { width, height, close: vi.fn() }
    const open = vi.fn(async () => bitmap)
    vi.stubGlobal('createImageBitmap', open)
    const drawn = vi.fn()
    const pen = { fillStyle: '', fillRect: vi.fn(), drawImage: drawn, getImageData: () => ({ data: [...pixel, ...other] }) }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done({ size: sizes.shift(), type: 'image/jpeg' } as Blob))
    return { bitmap, open, drawn, pen }
  }

  it('draws it again upright and small, and lets go of it', async () => {
    const { bitmap, open, drawn } = drawing(4000, 3000, [1000])
    expect((await preparePicture(file)).size).toBe(1000)
    expect(open).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' })
    expect(drawn).toHaveBeenCalledWith(bitmap, 0, 0, 2576, 1932)
    expect(bitmap.close).toHaveBeenCalled()
  })

  it('puts see-through artwork on the ground that hides the least of it', async () => {
    const on = async (pixel: number[], other = pixel, type = 'image/png') => {
      const { pen } = drawing(10, 10, [1000], pixel, other)
      await preparePicture(new File(['x'], 'a', { type }))
      return pen.fillStyle
    }
    const [white, grey, black] = [255, 119, 0].map((c) => [c, c, c, 255])
    expect(await on(black)).toBe('rgb(255 255 255)')
    expect(await on(white)).toBe('rgb(119 119 119)')
    expect(await on(white, black)).toBe('rgb(119 119 119)')
    expect(await on(white, grey)).toBe('rgb(34 34 34)')
    expect(await on(white, white, 'image/jpeg')).toBe('#fff') // a photo has nothing to see through
  })

  it('tries once more when it is too large, then says so', async () => {
    drawing(100, 100, [6e6, 1000])
    expect((await preparePicture(file)).size).toBe(1000)
    drawing(100, 100, [6e6, 6e6])
    await expect(preparePicture(file)).rejects.toThrow('too large to send')
  })

  it('says when a file is no picture, or far too large', async () => {
    vi.stubGlobal('createImageBitmap', async () => { throw new Error('no') })
    await expect(preparePicture(file)).rejects.toThrow('cannot open this picture')
    await expect(preparePicture({ size: 26 * 1024 * 1024 } as File)).rejects.toThrow('larger than 25 MB')
  })

  it('shows the picture that was sent beside its own check only', async () => {
    drawing(100, 100, [1000])
    const [make, drop] = [vi.fn(() => 'blob:label'), vi.fn()]
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: make, revokeObjectURL: drop }))
    const part = vi.spyOn(FormData.prototype, 'append').mockImplementation(() => undefined)
    const lines = [{ ...at('An eco-friendly staple.'), box: { left: 0.1, top: 0.2, width: 0.5, height: 0.1 } }]
    fakeApi({ 'POST /api/v1/auth/sign-out': () => new Response(null, { status: 204 }), [POST]: () => json(202, check({ kind: 'Picture', state: 'Queued', answer: null })), [GET]: () => json(200, check({ kind: 'Picture', lines })) })
    const page = renderAt('/label-check')
    await userEvent.click(await screen.findByRole('button', { name: 'Label picture' }))
    await userEvent.upload(screen.getByLabelText(/Picture of the label/), file)
    await userEvent.click(screen.getByRole('button', { name: 'Label picture' })) // already chosen: the file stays
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    expect(await screen.findByRole('img', { name: 'Your label' })).toHaveAttribute('src', 'blob:label')
    expect(screen.getByRole('button', { name: 'Claim 1, go to its answer' })).toBeInTheDocument()
    // The second claim's line has no box: its card stays, without a way to the label.
    expect(screen.queryByRole('button', { name: 'Claim 2, show it on the label' })).not.toBeInTheDocument()
    expect(screen.getByText('The words we read on it')).toBeInTheDocument()
    expect(part.mock.calls.map(([name]) => name).sort()).toEqual(['market', 'picture']) // the names the server reads
    expect(part).toHaveBeenCalledWith('market', 'Both')
    expect(drop).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(drop).toHaveBeenCalledWith('blob:label')) // gone with the session, not only with the page
    page.unmount()

    fakeApi({ 'GET /api/v1/labels/checks/k2': () => json(200, check({ id: 'k2', kind: 'Picture', lines })) })
    renderAt('/label-check/k2')
    expect(await screen.findByText(/We do not keep pictures/)).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Your label' })).not.toBeInTheDocument()
  })
})

describe('marks', () => {
  const places = (...p: [number, number][]) => ({ places: p.map(([start, length]) => ({ start, length })) }) as LabelClaim

  it('cuts overlapping, repeated and impossible places into pieces that hold every letter once', () => {
    const pieces = piecesOf('eco cotton eco', [places([0, 10], [11, 3]), places([4, 6]), places([90, 5]), places()])
    expect(pieces.map((p) => [p.text, p.claims, p.starts])).toEqual([['eco ', [0], [0]], ['cotton', [0, 1], [1]], [' ', [], []], ['eco', [0], []]])
  })

  it('puts a claim over two lines in both boxes, and its number on the first', () => {
    const box = { left: 0, top: 0, width: 1, height: 0.1 }
    const boxes = boxesOf([{ start: 0, length: 5, box }, { start: 6, length: 5, box: null }, { start: 12, length: 5, box }], [places([3, 12]), places([13, 2])])
    expect(boxes.map((b) => [b.claims, b.starts])).toEqual([[[0], [0]], [[0, 1], [1]]])
  })
})

describe('a dropped label picture', () => {
  const png = (name = 'tee.png', type = 'image/png') => new File(['x'], name, { type })
  const drag = (...files: File[]) => ({ dataTransfer: { types: ['Files'], files, items: [], dropEffect: 'copy' } })
  const formOf = () => screen.findByRole('form', { name: 'Check a label' })
  const shown = 'Drop the picture here'

  it('is chosen in any of the three ways, is not sent yet, and leaves the typed words', async () => {
    const f = fakeApi({ [WORDING]: noWords })
    renderAt('/label-check')
    await userEvent.type(await screen.findByLabelText('Words on the label'), 'Organic tee')
    fireEvent.dragOver(screen.getByLabelText('Words on the label'), drag()) // no file can be read yet
    expect(screen.getByText(shown)).toBeInTheDocument()
    fireEvent.drop(screen.getByLabelText('Words on the label'), drag(png()))
    expect(screen.queryByText(shown)).toBeNull()
    expect(screen.getByRole('button', { name: 'Label picture' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('tee.png')).toBeInTheDocument()
    expect(screen.getByText('Picture chosen: tee.png', { selector: '[role=status] *' })).toBeInTheDocument()
    expect(screen.getByLabelText(/^Picture of the label/)).toHaveFocus()
    const said = screen.getByText('Picture chosen: tee.png', { selector: '[role=status] *' })
    fireEvent.drop(await formOf(), drag(png())) // another picture of the same name is announced again
    expect(screen.getByText('Picture chosen: tee.png', { selector: '[role=status] *' })).not.toBe(said)
    expect(calls(f, POST)).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: 'Paste text' }))
    expect(screen.getByLabelText('Words on the label')).toHaveValue('Organic tee')
  })

  it('says what is wrong with the drop and keeps the picture chosen before', async () => {
    fakeApi({})
    renderAt('/label-check')
    const form = await formOf()
    fireEvent.drop(form, drag(png()))
    fireEvent.drop(form, drag(png('a.png'), png('b.png')))
    expect(screen.getByRole('alert')).toHaveTextContent('Drop one picture at a time.')
    fireEvent.drop(form, drag(png('report.pdf', 'application/pdf')))
    expect(screen.getByRole('alert')).toHaveTextContent('This file cannot be used. Drop a PNG, JPEG or WebP picture.')
    const large = png('large.png')
    Object.defineProperty(large, 'size', { value: 26 * 1024 * 1024 })
    fireEvent.drop(form, drag(large))
    expect(screen.getByRole('alert')).toHaveTextContent('larger than 25 MB')
    expect(screen.getByText('tee.png')).toBeInTheDocument()
    fireEvent.drop(form, drag(png('next.webp', 'image/webp')))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('next.webp')).toBeInTheDocument()
  })

  it('can be replaced with the button, also by the file chosen before it', async () => {
    fakeApi({})
    renderAt('/label-check')
    await userEvent.click(await screen.findByRole('button', { name: 'Label picture' }))
    const input = screen.getByLabelText<HTMLInputElement>(/^Picture of the label/)
    const a = png('a.png')
    await userEvent.upload(input, a)
    expect(input.value).toBe('') // a browser says nothing when the same file is chosen while it still holds it
    fireEvent.drop(await formOf(), drag(png('b.png')))
    expect(screen.getByText('b.png')).toBeInTheDocument()
    await userEvent.upload(input, a)
    expect(screen.getByText('a.png')).toBeInTheDocument()
  })

  it('beside the form does nothing, and the browser does not open it', async () => {
    fakeApi({})
    const page = renderAt('/label-check')
    const form = await formOf()
    fireEvent.dragOver(form, drag())
    expect(fireEvent.dragOver(document.body, drag())).toBe(false) // false: the browser's own way was stopped
    expect(screen.queryByText(shown)).toBeNull()
    expect(fireEvent.drop(document.body, drag(png()))).toBe(false)
    expect(screen.queryByText('tee.png')).toBeNull()
    fireEvent.dragOver(form, drag())
    fireEvent.dragEnter(form.firstElementChild!, drag())
    fireEvent.dragLeave(form, drag()) // from one element to the next
    expect(screen.getByText(shown)).toBeInTheDocument()
    fireEvent.dragLeave(form.firstElementChild!, drag())
    expect(screen.queryByText(shown)).toBeNull()
    fireEvent.dragOver(form, drag())
    fireEvent.pointerMove(document.body) // the drag was cancelled without a word
    expect(screen.queryByText(shown)).toBeNull()
    page.unmount()
    expect(fireEvent.dragOver(document.body, drag())).toBe(true)
  })

  it('leaves dragged words to the browser', async () => {
    fakeApi({})
    renderAt('/label-check')
    const words = await screen.findByLabelText('Words on the label')
    const text = { dataTransfer: { types: ['text/plain'], files: [] } }
    expect(fireEvent.dragOver(words, text)).toBe(true)
    expect(fireEvent.drop(words, text)).toBe(true)
    expect(screen.queryByText(shown)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('is not taken while a label is on its way', async () => {
    fakeApi({ [WORDING]: noWords, [POST]: () => new Promise<Response>(() => {}) })
    renderAt('/label-check')
    await userEvent.type(await screen.findByLabelText('Words on the label'), 'Organic tee')
    await userEvent.click(screen.getByRole('button', { name: 'Check this label' }))
    const form = await formOf()
    fireEvent.dragOver(form, drag())
    expect(screen.queryByText(shown)).toBeNull()
    expect(fireEvent.drop(form, drag(png()))).toBe(false)
    expect(screen.getByLabelText('Words on the label')).toBeInTheDocument()
  })

  it('goes by its name when the system gives no type, and is never a folder', () => {
    const data = (file: File, isDirectory = false) => ({ files: [file], items: [{ kind: 'file', webkitGetAsEntry: () => ({ isDirectory }) }] }) as unknown as DataTransfer
    expect(droppedPicture(data(png('Label.JPG', ''))).name).toBe('Label.JPG')
    expect(() => droppedPicture(data(png('label', '')))).toThrow('cannot be used')
    expect(() => droppedPicture(data(png('folder.png', ''), true))).toThrow('cannot be used')
  })
})
