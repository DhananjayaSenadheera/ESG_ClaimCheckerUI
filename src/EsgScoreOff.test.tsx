import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { SessionProvider } from './auth/SessionProvider'
import { features } from './features'

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

function open(path: string) {
  const asked: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    asked.push(url)
    if (url === '/health') return new Response('Healthy')
    if (url === '/api/v1/me') return json({ email: 'me@example.test', roles: ['Analyst'] })
    if (url === '/api/v1/companies/c1') return json({ id: 'c1', name: 'Acme', registryNumber: null, sector: null, country: null, reports: [] })
    return new Response(JSON.stringify({ error: 'Not part of this test.' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
  }))
  render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>)
  return asked
}
const shipped = features.esgScore
afterEach(() => { features.esgScore = shipped; vi.unstubAllGlobals() })

describe('the ESG score switch', () => {
  it('ships switched off', () => expect(features.esgScore).toBe(false))

  it('leaves the score off the company page when off', async () => {
    features.esgScore = false
    open('/companies/c1')
    expect(await screen.findByRole('heading', { name: 'Reports' })).toBeInTheDocument()
    expect(screen.queryByText(/ESG score/)).toBeNull()
  })

  it('shows the score on the company page when on', async () => {
    features.esgScore = true
    open('/companies/c1')
    expect(await screen.findByRole('link', { name: 'Open ESG score' })).toBeInTheDocument()
  })

  it('answers an old link with the not-found page and asks the server for no score data', async () => {
    features.esgScore = false
    const asked = open('/companies/c1/esg')
    await vi.waitFor(() => expect(document.title).toMatch(/not found/i))
    expect(asked.filter((u) => u.includes('/esg') || u.includes('company-data'))).toEqual([])
  })
})
