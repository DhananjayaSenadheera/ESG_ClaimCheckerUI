import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { fetchApiHealth, HEALTH_RECHECK_MS } from './api/health'
import { SessionProvider } from './auth/SessionProvider'
import { ApiStatus, ApiStatusView } from './components/ApiStatus'

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** A fake API: routes "METHOD path" to a handler; /health is always healthy. */
function fakeApi(routes: Record<string, Handler>) {
  const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/health') return new Response('Healthy', { status: 200 })
    const key = `${init?.method ?? 'GET'} ${url}`
    const h = routes[key] ?? (key === 'GET /api/v1/companies' ? () => json(200, []) : undefined)
    if (!h) throw new Error(`Unexpected request ${key}`)
    return h(url, init)
  })
  vi.stubGlobal('fetch', f)
  return f
}

// Made up per run, so no password literal sits in the repo.
const TEST_PW = `pw-${crypto.randomUUID()}`

const signedIn = { 'GET /api/v1/me': () => json(200, { email: 'ana@example.test', roles: ['Analyst'] }) }
const signedOut = { 'GET /api/v1/me': () => json(401) }

function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>)
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('shell (signed in)', () => {
  it('shows every main section and who is signed in', async () => {
    fakeApi(signedIn)
    renderAt('/')
    for (const label of ['Home', 'Label check', 'Checks', 'Companies', 'Suppliers', 'Evidence', 'Rule sets', 'Sign-off', 'Settings']) {
      expect(await screen.findByRole('link', { name: label })).toBeInTheDocument()
    }
    expect(screen.getByText('ana@example.test')).toBeInTheDocument()
    expect(screen.getByText('Analyst')).toBeInTheDocument()
  })

  it('marks the current page as active', async () => {
    fakeApi(signedIn)
    renderAt('/evidence')
    expect(await screen.findByRole('link', { name: 'Evidence' })).toHaveClass('active')
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveClass('active')
  })

  it('shows a not-found page for unknown paths', async () => {
    fakeApi(signedIn)
    renderAt('/nope')
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })

  const empty = { totals: { companies: 0, reports: 0, checks: 0, claims: 0, awaitingSignOff: 0, signedOff: 0 }, verdicts: {}, bands: {}, prohibitedInEu: 0, companies: [], recent: [] }

  it('shows getting-started steps before the first check', async () => {
    fakeApi({ ...signedIn, 'GET /api/v1/dashboard': () => json(200, empty) })
    renderAt('/')
    expect(await screen.findByRole('link', { name: 'Upload report' })).toHaveAttribute('href', '/companies')
    expect(screen.getByRole('link', { name: 'Start check' })).toHaveAttribute('href', '/checks')
    expect(screen.getByRole('link', { name: 'Open sign-off' })).toHaveAttribute('href', '/sign-off')
  })

  it('keeps upload disabled for viewers', async () => {
    fakeApi({ 'GET /api/v1/me': () => json(200, { email: 'v@example.test', roles: ['Viewer'] }), 'GET /api/v1/dashboard': () => json(200, empty) })
    renderAt('/')
    expect(await screen.findByRole('button', { name: 'Upload report' })).toBeDisabled()
  })

  it('shows where every company stands once checks exist', async () => {
    fakeApi({ ...signedIn, 'GET /api/v1/dashboard': () => json(200, {
      totals: { companies: 2, reports: 3, checks: 4, claims: 200, awaitingSignOff: 1, signedOff: 2 },
      verdicts: { Supported: 50, PartlySupported: 80, Contradicted: 3, NotSupported: 2, InsufficientEvidence: 65 },
      bands: { High: 5, Medium: 120, Low: 75 }, prohibitedInEu: 40,
      companies: [
        { companyId: 'c1', company: 'Tesco PLC', sector: 'Retail', checkId: 'k1', report: 'Sustainability report', year: 2025, state: 'SignedOff', completedAt: null,
          claims: 122, verdicts: {}, needsAttention: 2, high: 3, medium: 80, low: 39, topScore: 66 },
        { companyId: 'c2', company: 'Unilever', sector: null, checkId: null, report: null, year: null, state: null, completedAt: null,
          claims: 0, verdicts: {}, needsAttention: 0, high: 0, medium: 0, low: 0, topScore: null },
      ],
      recent: [{ checkId: 'k1', companyId: 'c1', company: 'Tesco PLC', report: 'Sustainability report', state: 'SignedOff', startedAt: '2026-12-21T10:00:00Z' }],
    }) })
    renderAt('/')
    const totals = await screen.findByRole('list', { name: 'Totals' })
    expect(within(totals).getByText('Need attention').closest('li')).toHaveTextContent('5')
    expect(within(totals).getByRole('link', { name: /Waiting for sign-off/ })).toHaveAttribute('href', '/sign-off')
    expect(screen.getByRole('img', { name: /Contradicted 3/ })).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Where each company stands' })
    const rows = within(table).getAllByRole('row').slice(2) // after the header and filter rows
    expect(rows[0]).toHaveTextContent('Tesco PLC') // most needing attention first
    expect(within(rows[0]).getByRole('link', { name: 'Sustainability report' })).toHaveAttribute('href', '/checks/k1')
    expect(rows[1]).toHaveTextContent('No finished check')
  })

  it('signs out and goes to the sign-in page', async () => {
    const f = fakeApi({ ...signedIn, 'POST /api/v1/auth/sign-out': () => json(204) })
    renderAt('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: 'Sign in to the ESG Claim Checker' })).toBeInTheDocument()
    expect(f).toHaveBeenCalledWith('/api/v1/auth/sign-out', expect.objectContaining({ method: 'POST' }))
  })
})

describe('sign-in', () => {
  it('sends signed-out people to sign in, then back where they were going', async () => {
    let signedInNow = false
    fakeApi({
      'GET /api/v1/me': () => (signedInNow ? json(200, { email: 'ana@example.test', roles: ['Analyst'] }) : json(401)),
      'POST /api/v1/auth/sign-in': (_u, init) => {
        expect(JSON.parse(String(init?.body))).toEqual({ email: 'ana@example.test', password: TEST_PW, code: '123456' })
        signedInNow = true
        return json(204)
      },
    })
    renderAt('/evidence')
    await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.test')
    await userEvent.type(screen.getByLabelText('Password'), TEST_PW)
    const signIn = screen.getByRole('button', { name: 'Sign in' })
    expect(signIn).toBeDisabled() // no code yet
    await userEvent.type(screen.getByLabelText('Code from your authenticator app'), '12a3456')
    await userEvent.click(signIn)
    expect(await screen.findByRole('heading', { name: 'Evidence' })).toBeInTheDocument()
  })

  it.each([
    [401, { error: 'Email, password or code is wrong.' }, 'Email, password or code is wrong.'],
    [423, { error: 'Too many failed attempts. Try again in 15 minutes.' }, 'Too many failed attempts. Try again in 15 minutes.'],
    [429, undefined, 'Too many attempts. Wait a minute and try again.'],
  ])('shows the reason when sign-in fails (%i) and clears the code', async (status, body, message) => {
    fakeApi({ ...signedOut, 'POST /api/v1/auth/sign-in': () => json(status, body) })
    renderAt('/sign-in')
    await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.test')
    await userEvent.type(screen.getByLabelText('Password'), 'pw')
    await userEvent.type(screen.getByLabelText('Code from your authenticator app'), '123456')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText('Code from your authenticator app')).toHaveValue('')
  })

  it('says so when the API cannot be reached, and can try again', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    renderAt('/')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('invite', () => {
  const pending = { email: 'new@example.test', role: 'Reviewer', authenticatorKey: 'ABCDEFGHIJKLMNOP', otpAuthUri: 'otpauth://totp/x?secret=ABCDEFGHIJKLMNOP' }

  it('shows the key, then sets the password and code and goes to sign-in', async () => {
    fakeApi({
      ...signedOut,
      'GET /api/v1/invites/tok1': () => json(200, pending),
      'POST /api/v1/invites/tok1/accept': (_u, init) => {
        expect(JSON.parse(String(init?.body))).toEqual({ password: TEST_PW, code: '654321' })
        return json(204)
      },
    })
    renderAt('/invite/tok1')
    expect(await screen.findByText('new@example.test · Reviewer')).toBeInTheDocument()
    expect(screen.getByLabelText('Authenticator key')).toHaveTextContent('ABCD EFGH IJKL MNOP')
    await userEvent.type(screen.getByLabelText('Password (12 characters or more)'), TEST_PW)
    await userEvent.type(screen.getByLabelText('Type it again'), TEST_PW)
    await userEvent.type(screen.getByLabelText('6-digit code'), '654321')
    await userEvent.click(screen.getByRole('button', { name: 'Finish setup' }))
    expect(await screen.findByText('Your account is ready. Sign in with your password and a new code.')).toBeInTheDocument()
  })

  it('stops when the passwords differ', async () => {
    const f = fakeApi({ ...signedOut, 'GET /api/v1/invites/tok2': () => json(200, pending) })
    renderAt('/invite/tok2')
    await userEvent.type(await screen.findByLabelText('Password (12 characters or more)'), TEST_PW)
    await userEvent.type(screen.getByLabelText('Type it again'), `${TEST_PW}-different`)
    await userEvent.type(screen.getByLabelText('6-digit code'), '654321')
    await userEvent.click(screen.getByRole('button', { name: 'Finish setup' }))
    expect(screen.getByRole('alert')).toHaveTextContent('The two passwords do not match.')
    expect(f).not.toHaveBeenCalledWith('/api/v1/invites/tok2/accept', expect.anything())
  })

  it('explains an expired or used invite', async () => {
    fakeApi({ ...signedOut, 'GET /api/v1/invites/old': () => json(404) })
    renderAt('/invite/old')
    expect(await screen.findByRole('alert')).toHaveTextContent('expired or has already been used')
  })
})

describe('API status', () => {
  const res = (status: number, body: string) => new Response(body, { status })

  it('is ok only when /health answers 200 Healthy', async () => {
    expect(await fetchApiHealth(vi.fn().mockResolvedValue(res(200, 'Healthy')))).toBe('ok')
  })

  it.each([
    ['an unhealthy answer', vi.fn().mockResolvedValue(res(503, 'Unhealthy'))],
    ['a 200 that is not Healthy', vi.fn().mockResolvedValue(res(200, 'Degraded'))],
    ['a network error', vi.fn().mockRejectedValue(new Error('offline'))],
  ])('is down on %s', async (_name, f) => {
    expect(await fetchApiHealth(f)).toBe('down')
  })

  it('tells people what it is doing in each state', () => {
    const { rerender } = render(<ApiStatusView health="checking" />)
    expect(screen.getByRole('status')).toHaveTextContent('Checking API…')
    rerender(<ApiStatusView health="down" />)
    expect(screen.getByRole('status')).toHaveTextContent('API not reachable')
  })

  it('updates when the API comes back, without a reload', async () => {
    vi.useFakeTimers()
    const f = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(new Response('Healthy', { status: 200 }))
    vi.stubGlobal('fetch', f)
    render(<ApiStatus />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('status')).toHaveTextContent('API not reachable')
    await act(async () => { await vi.advanceTimersByTimeAsync(HEALTH_RECHECK_MS) })
    expect(screen.getByRole('status')).toHaveTextContent('API connected')
  })
})

