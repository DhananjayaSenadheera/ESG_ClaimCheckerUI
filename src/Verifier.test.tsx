import { render, screen, waitFor, within } from '@testing-library/react'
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

const FLAG = 'It says the EU rules ban offsets, which the finding does not state.'
const base = { page: 2, quote: 'q', claimType: 'Offset', factLabel: 'Observed', verdict: 'PartlySupported', reason: 'r', evidence: [], rules: [] }

function check(removed: boolean) {
  return {
    id: 'k1', reportId: 'r1', state: 'ReadyForSignOff', startedAt: '2026-12-21T10:00:00Z', completedAt: '2026-12-21T10:05:00Z', failureReason: null,
    modelId: 'm', promptVersion: 'p', ruleSetVersions: [], replayHash: 'f'.repeat(64),
    claims: [
      { ...base, key: 'c0001', claim: 'Deliveries are carbon neutral.', explanation: removed ? null : 'The EU bans offsets, so this fails.',
        explanationCheck: { verified: false, flag: FLAG, removed } },
      { ...base, key: 'c0002', claim: 'Emissions fell 68%.', explanation: 'The report shows a 68% fall.', explanationCheck: { verified: true, flag: null, removed: false } },
    ],
  }
}

describe('step 3 verifier', () => {
  it('a flagged summary blocks sign-off until a reviewer removes it', async () => {
    let removed = false
    fakeApi(['Reviewer'], {
      'GET /api/v1/checks/k1': () => json(200, check(removed)),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: true, whyNot: removed ? null : 'The verifier flagged 1 explanation.' }),
      'POST /api/v1/checks/k1/claims/c0001/remove-explanation': () => { removed = true; return json(204) },
    })
    renderAt('/checks/k1')
    const panel = await screen.findByRole('region', { name: 'Sign-off' })
    expect(within(panel).getByRole('status')).toHaveTextContent('The verifier flagged 1 summary')
    expect(within(panel).getByRole('button', { name: 'Sign off' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Send back' })).toBeEnabled()

    const table = screen.getByRole('table', { name: 'All claims found in the report' })
    expect(within(table).getByText('Flagged')).toBeInTheDocument()
    expect(within(table).getByText('Verified')).toBeInTheDocument()
    await userEvent.click(within(table).getByRole('button', { name: 'Show details for: Deliveries are carbon neutral.' }))
    const box = screen.getByRole('group', { name: 'Flagged summary' })
    expect(box).toHaveTextContent(FLAG)
    await userEvent.type(within(panel).getByLabelText(/Note for the record/), 'Read it all.')
    await userEvent.click(within(box).getByRole('button', { name: 'Remove this summary' }))

    // The check reloads and the sign-off box loses the flag, but not the note.
    expect(await screen.findByText(/A reviewer removed the summary/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign off' })).toBeEnabled())
    expect(within(screen.getByRole('region', { name: 'Sign-off' })).queryByRole('status')).toBeNull()
    expect(screen.getByLabelText(/Note for the record/)).toHaveValue('Read it all.')
  })

  it('an analyst sees the flag but cannot remove the summary', async () => {
    fakeApi(['Analyst'], {
      'GET /api/v1/checks/k1': () => json(200, check(false)),
      'GET /api/v1/checks/k1/sign-off': () => json(200, { history: [], canDecide: false, whyNot: null }),
    })
    renderAt('/checks/k1')
    const table = await screen.findByRole('table', { name: 'All claims found in the report' })
    await userEvent.click(within(table).getByRole('button', { name: 'Show details for: Deliveries are carbon neutral.' }))
    expect(screen.getByRole('group', { name: 'Flagged summary' })).toHaveTextContent(FLAG)
    expect(screen.queryByRole('button', { name: 'Remove this summary' })).toBeNull()
  })
})
