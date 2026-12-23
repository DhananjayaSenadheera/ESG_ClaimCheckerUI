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
afterEach(() => vi.unstubAllGlobals())

const claim = { key: 'c0001', explanationCheck: null, page: 1, quote: 'q', claim: 'We are carbon neutral.', claimType: 'Offset', factLabel: 'Observed', verdict: 'PartlySupported', reason: 'r', explanation: null, evidence: [], rules: [] }
const check = (state: string) => ({ id: 'k1', reportId: 'r1', state, startedAt: '2026-12-21T10:00:00Z', completedAt: '2026-12-21T10:05:00Z', failureReason: null,
  modelId: 'm', promptVersion: 'p', ruleSetVersions: [], replayHash: 'f'.repeat(64), claims: [claim] })

describe('sign-off', () => {
  it('lists checks waiting for a reviewer', async () => {
    fakeApi(['Reviewer'], {
      'GET /api/v1/checks/awaiting-sign-off': () => json(200, [{ checkId: 'k1', companyId: 'c1', company: 'Tesco PLC', report: 'Sustainability report', year: 2025, startedAt: '2026-12-21T10:00:00Z', startedBy: 'analyst@example.test', claims: 73 }]),
    })
    renderAt('/sign-off')
    const table = await screen.findByRole('table', { name: 'Checks waiting for a reviewer' })
    expect(within(table).getByText('Sustainability report (2025)')).toBeInTheDocument()
    expect(within(table).getByRole('link', { name: 'Review' })).toHaveAttribute('href', '/checks/k1')
  })

  it('a reviewer signs off, and then the PDF can be downloaded', async () => {
    let state = 'ReadyForSignOff'
    const history: unknown[] = []
    fakeApi(['Reviewer'], {
      'GET /api/v1/checks/k1': () => json(200, check(state)),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history, canDecide: state === 'ReadyForSignOff', whyNot: null }),
      'POST /api/v1/checks/k1/sign-off': (init) => {
        const body = JSON.parse(String(init?.body)) as { decision: string; note: string | null }
        expect(body).toEqual({ decision: 'SignedOff', note: 'Looks right.' })
        state = 'SignedOff'
        history.push({ decision: 'SignedOff', by: 'me@example.test', note: 'Looks right.', at: '2026-12-21T10:10:00Z' })
        return json(204)
      },
    })
    renderAt('/checks/k1')
    const panel = await screen.findByRole('region', { name: 'Sign-off' })
    expect(within(panel).getByText('Waiting for a reviewer')).toBeInTheDocument()
    await userEvent.type(within(panel).getByLabelText(/Note for the record/), 'Looks right.')
    await userEvent.click(within(panel).getByRole('button', { name: 'Sign off' }))
    expect(await within(panel).findByRole('link', { name: 'Download the PDF report' })).toHaveAttribute('href', '/api/v1/checks/k1/report.pdf')
    expect(within(panel).getByRole('table', { name: 'Sign-off decisions so far' })).toHaveTextContent('Looks right.')
  })

  it('sending back needs a note', async () => {
    fakeApi(['Admin'], {
      'GET /api/v1/checks/k1': () => json(200, check('ReadyForSignOff')),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: true, whyNot: null }),
    })
    renderAt('/checks/k1')
    const panel = await screen.findByRole('region', { name: 'Sign-off' })
    await userEvent.click(within(panel).getByRole('button', { name: 'Send back' }))
    expect(within(panel).getByRole('alert')).toHaveTextContent('Say why the check is sent back.')
  })

  it('warns before the page closes while a note is not sent yet', async () => {
    fakeApi(['Reviewer'], {
      'GET /api/v1/checks/k1': () => json(200, check('ReadyForSignOff')),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: true, whyNot: null }),
    })
    renderAt('/checks/k1')
    const note = await screen.findByLabelText(/Note for the record/)
    const warns = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(warns()).toBe(false)
    await userEvent.type(note, 'Add the base year.')
    expect(warns()).toBe(true)
    await userEvent.clear(note)
    expect(warns()).toBe(false)
  })

  it('the person who started a check is told someone else must sign it off, and analysts cannot decide', async () => {
    fakeApi(['Admin'], {
      'GET /api/v1/checks/k1': () => json(200, check('ReadyForSignOff')),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: false, whyNot: 'You started this check, so someone else must sign it off.' }),
    })
    renderAt('/checks/k1')
    const panel = await screen.findByRole('region', { name: 'Sign-off' })
    expect(within(panel).getByText(/someone else must sign it off/)).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Sign off' })).not.toBeInTheDocument()
  })

  it('analysts see that a reviewer signs off and nothing exports before then', async () => {
    fakeApi(['Analyst'], {
      'GET /api/v1/checks/k1': () => json(200, check('ReadyForSignOff')),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: false, whyNot: null }),
    })
    renderAt('/checks/k1')
    const panel = await screen.findByRole('region', { name: 'Sign-off' })
    expect(within(panel).getByText(/A reviewer or admin signs off this check/)).toBeInTheDocument()
    expect(within(panel).queryByRole('link', { name: 'Download the PDF report' })).not.toBeInTheDocument()
  })
})
