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
  expect(within(section).getByText('Our rules: version 1.0')).toBeInTheDocument()
  expect(screen.queryByRole('table', { name: 'Rule sets at a glance' })).toBeNull() // an older server sends no dates
  expect(within(section).getByRole('link', { name: 'Official source' })).toHaveAttribute('href', 'https://www.gov.uk/x')
  expect(within(section).getByText('GCC-1')).toBeInTheDocument()
  expect(within(section).getByText('The claim must match what the evidence shows.')).toBeInTheDocument()
  const note = screen.getByRole('region', { name: 'Not a rule set: the EU Green Claims Directive' })
  expect(note).toHaveTextContent('never adopted')
  expect(within(note).getByRole('link', { name: 'Work programme 2027' })).toHaveAttribute('href', expect.stringContaining('commission-work-programme-2027'))
})

const about = (over: object) => ({ shortName: 'A set', where: 'UK', kind: 'Law', appliesFrom: '2026-09-27', latest: true, next: 'Nothing planned.', checkedOn: '2026-12-22', ...over })
const set = (name: string, code: string, over: object) => ({ name, versionId: `${name}@1.0+0`, title: `${name} in full`, source: 'https://example.test', rules: [{ code, title: 'A rule', description: 'Checks a thing.' }], about: about(over) })

it('shows when each set applies from, whether it is the latest, and one colour per set', async () => {
  fake({ '/api/v1/rule-sets': () => json(200, [
    set('eu-empco', 'EMP-1', { shortName: 'EU law' }),
    set('carbon-footprint', 'CFP-1', { shortName: 'Carbon', appliesFrom: '2004-03', latest: false, next: 'A new edition is coming.' }),
  ]) })
  render_()
  const glance = await screen.findByRole('table', { name: 'Rule sets at a glance' })
  const [, eu, carbon] = within(glance).getAllByRole('row')
  expect(eu).toHaveTextContent('EU law27 Sept 2026Latest version')
  expect(carbon).toHaveTextContent('CarbonMar 2004Newer version exists')
  expect(carbon).toHaveTextContent('A new edition is coming.')
  expect(within(glance).getByRole('link', { name: 'EU law' })).toHaveAttribute('href', '#rs-eu-empco')

  const section = screen.getByRole('region', { name: 'eu-empco in full' })
  expect(section).toHaveTextContent('Applies from 27 Sept 2026 · Latest version, checked 22 Dec 2026')
  expect(within(section).getByRole('table', { name: 'Rules in this set (EU law)' })).toHaveTextContent('27 Sept 2026')
  expect(within(glance).getByRole('link', { name: 'EU law' })).toHaveClass('rs-eu')
  expect(within(section).getByText('EMP-1')).toHaveClass('rs-eu')
  expect(screen.getByText('CFP-1')).toHaveClass('rs-carbon')
})

it('says so when the rule sets cannot be loaded', async () => {
  fake({ '/api/v1/rule-sets': () => json(500) })
  render_()
  expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong (500)')
})
