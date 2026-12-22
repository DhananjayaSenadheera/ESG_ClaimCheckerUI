import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { formatRulingDate } from './api/dates'
import { SessionProvider } from './auth/SessionProvider'

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function openApp(checksStatus = 200) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === '/health') return new Response('Healthy')
    if (url === '/api/v1/me') return json(200, { email: 'me@example.test', roles: ['Analyst'] })
    if (url === '/api/v1/companies') return json(200, [{ id: 'c1', name: 'Tesco PLC', sector: 'supermarket', country: null, reports: 1 }, { id: 'c2', name: 'Shell', sector: null, country: null, reports: 1 }])
    if (url === '/api/v1/checks') return json(checksStatus, checksStatus === 200 ? [{ checkId: 'k1', companyId: 'c1', company: 'Tesco PLC', report: 'Annual report', year: 2025, state: 'SignedOff', startedAt: '2026-12-20T10:00:00Z', claims: 80 }] : { error: 'x' })
    if (url === '/api/v1/rule-sets') return json(200, [])
    return json(404, { error: 'Not found.' })
  }))
  return render(<MemoryRouter initialEntries={['/nope']}><SessionProvider><App /></SessionProvider></MemoryRouter>)
}
afterEach(() => vi.unstubAllGlobals())

describe('search or go to', () => {
  it('opens with Ctrl+K, finds companies and checks, and goes there with Enter', async () => {
    openApp()
    await screen.findByRole('heading', { name: 'Page not found' })
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const box = await screen.findByRole('combobox', { name: 'Search pages, companies and checks' })
    await userEvent.type(box, 'tesco')
    const list = screen.getByRole('listbox', { name: 'Results' })
    expect(await within(list).findByText('Tesco PLC: Annual report (2025)')).toBeInTheDocument()
    expect(within(list).getAllByRole('option')).toHaveLength(2)
    expect(within(list).queryByText('Shell')).toBeNull()
    await userEvent.type(box, '{ArrowDown}{ArrowUp}{Enter}')
    expect(document.querySelector('.search-dialog')).not.toHaveAttribute('open')
    expect(document.title).toBe('Company · ESG Claim Checker')
    expect(await screen.findByText('Not found.')).toBeInTheDocument() // the company page, which this fake API does not have
  })

  it('opens from the sidebar button and goes to a page on click', async () => {
    openApp()
    await userEvent.click(await screen.findByRole('button', { name: /Search or go to/ }))
    await userEvent.click(await screen.findByRole('option', { name: /Rule sets/ }))
    expect(await screen.findByRole('heading', { name: 'Rule sets' })).toBeInTheDocument()
    expect(document.title).toBe('Rule sets · ESG Claim Checker')
  })

  it('says when nothing matches', async () => {
    openApp()
    await userEvent.click(await screen.findByRole('button', { name: /Search or go to/ }))
    await userEvent.type(screen.getByRole('combobox', { name: 'Search pages, companies and checks' }), 'zzz')
    expect(await screen.findByText('Nothing matches those words.')).toBeInTheDocument()
  })

  it('says when a list could not be loaded', async () => {
    openApp(500)
    await userEvent.click(await screen.findByRole('button', { name: /Search or go to/ }))
    expect(await screen.findByText('Some results could not be loaded.')).toBeInTheDocument()
  })
})

describe('ruling dates', () => {
  it('shows every published style the same way, and leaves the rest alone', () => {
    expect(formatRulingDate('2023-01-26')).toBe('26 Jan 2023')
    expect(formatRulingDate('08 November 2023')).toBe('8 Nov 2023')
    expect(formatRulingDate('Spring 2023')).toBe('Spring 2023')
    expect(formatRulingDate(null)).toBe('—')
  })
})
