import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import { SessionProvider } from './auth/SessionProvider'

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status })
afterEach(() => vi.unstubAllGlobals())

function fake(routes: Record<string, () => Response>) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === '/health') return new Response('Healthy')
    if (url === '/api/v1/me') return json(200, { email: 'v@example.test', roles: ['Viewer'] })
    if (url === '/api/v1/companies') return json(200, [])
    const h = routes[url]
    if (!h) throw new Error(`Unexpected request ${url}`)
    return h()
  }))
}

const render_ = () => render(<MemoryRouter initialEntries={['/rules']}><SessionProvider><App /></SessionProvider></MemoryRouter>)

it('lists each rule set with its version, source and rules', async () => {
  fake({ '/api/v1/rule-sets': () => json(200, [{
    name: 'uk-cma-gcc', versionId: 'uk-cma-gcc@1.0+4d2f0c0e7352', title: 'UK CMA Green Claims Code', source: 'https://www.gov.uk/x',
    rules: [{ code: 'GCC-1', title: 'Claims must be truthful and accurate', description: 'The claim must match what the evidence shows.' }],
  }]) })
  render_()
  const section = await screen.findByRole('region', { name: 'UK CMA Green Claims Code' })
  expect(within(section).getByText('uk-cma-gcc@1.0+4d2f0c0e7352')).toBeInTheDocument()
  expect(within(section).getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://www.gov.uk/x')
  expect(within(section).getByText('GCC-1')).toBeInTheDocument()
  expect(within(section).getByText('The claim must match what the evidence shows.')).toBeInTheDocument()
  const note = screen.getByRole('region', { name: 'Not a rule set: the EU Green Claims Directive' })
  expect(note).toHaveTextContent('never adopted')
  expect(within(note).getByRole('link', { name: 'Work programme 2027' })).toHaveAttribute('href', expect.stringContaining('commission-work-programme-2027'))
})

it('says so when the rule sets cannot be loaded', async () => {
  fake({ '/api/v1/rule-sets': () => json(500) })
  render_()
  expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong (500)')
})
