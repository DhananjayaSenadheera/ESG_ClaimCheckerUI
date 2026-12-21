import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { SessionProvider } from './auth/SessionProvider'

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function fakeApi(roles: string[], extra: Record<string, () => Response> = {}) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/health') return new Response('Healthy')
    const key = `${init?.method ?? 'GET'} ${url}`
    if (key === 'GET /api/v1/me') return json(200, { email: 'me@example.test', roles })
    const h = extra[key]
    if (!h) throw new Error(`Unexpected request ${key}`)
    return h()
  }))
}

const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>)
afterEach(() => vi.unstubAllGlobals())

describe('settings', () => {
  it('shows admins the limits and what is in use', async () => {
    fakeApi(['Admin'], {
      'GET /api/v1/limits': () => json(200, {
        limits: [
          { name: 'People with an account or an open invite', limit: '10', inUse: '4', setting: 'Limits:MaxUsers' },
          { name: 'Report pages', limit: '400', inUse: null, setting: 'Limits:UploadMaxPages' },
        ],
        spendCap: 'The monthly Claude spend cap is set in the Anthropic Console.',
      }),
    })
    renderAt('/settings')
    const table = await screen.findByRole('table', { name: 'Limits in force' })
    const row = within(table).getByText('People with an account or an open invite').closest('tr')!
    expect(row).toHaveTextContent('10')
    expect(row).toHaveTextContent('4')
    expect(within(table).getByText('Limits:UploadMaxPages')).toBeInTheDocument()
    expect(screen.getByText(/Anthropic Console/)).toBeInTheDocument()
  })

  it('tells others that only admins can see the settings', async () => {
    fakeApi(['Analyst'])
    renderAt('/settings')
    expect(await screen.findByText('Only admins can see the settings.')).toBeInTheDocument()
  })
})
