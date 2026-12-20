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

afterEach(() => vi.unstubAllGlobals())

const acme = { id: 'c1', name: 'Acme Energy plc', sector: 'Energy', country: 'GB', reports: 1 }
const detail = {
  id: 'c1', name: 'Acme Energy plc', registryNumber: '01234567', sector: 'Energy', country: 'GB',
  reports: [{ id: 'r1', title: 'Annual report 2025', year: 2025, pages: 212, fileHash: 'ab'.repeat(32), uploadedAt: '2026-12-20T10:00:00Z' }],
}

describe('companies', () => {
  it('lists companies in the page and the sidebar', async () => {
    fakeApi(['Viewer'], { 'GET /api/v1/companies': () => json(200, [acme]) })
    renderAt('/companies')
    const table = await screen.findByRole('table')
    expect(within(table).getByRole('link', { name: 'Acme Energy plc' })).toHaveAttribute('href', '/companies/c1')
    expect(screen.getAllByRole('link', { name: 'Acme Energy plc' })).toHaveLength(2) // table + sidebar
    expect(screen.queryByRole('form', { name: 'Add a company' })).not.toBeInTheDocument() // viewers cannot add
  })

  it('lets an analyst add a company and refreshes the lists', async () => {
    let companies: unknown[] = []
    const f = fakeApi(['Analyst'], {
      'GET /api/v1/companies': () => json(200, companies),
      'POST /api/v1/companies': (init) => {
        expect(JSON.parse(String(init?.body))).toEqual({ name: 'Acme Energy plc', sector: 'Energy', country: 'GB' })
        companies = [acme]
        return json(201, acme)
      },
    })
    renderAt('/companies')
    expect(await screen.findByText(/No companies yet\. Add the first one above\./)).toBeInTheDocument()
    const form = screen.getByRole('form', { name: 'Add a company' })
    await userEvent.type(within(form).getByLabelText('Company name'), 'Acme Energy plc')
    await userEvent.type(within(form).getByLabelText('Sector'), 'Energy')
    await userEvent.type(within(form).getByLabelText('Country'), 'gb')
    await userEvent.click(within(form).getByRole('button', { name: 'Add company' }))
    expect(await screen.findAllByRole('link', { name: 'Acme Energy plc' })).toHaveLength(2)
    expect(f).toHaveBeenCalledWith('/api/v1/companies', expect.objectContaining({ method: 'POST' }))
  })

  it('shows the reason when adding fails', async () => {
    fakeApi(['Admin'], {
      'GET /api/v1/companies': () => json(200, [acme]),
      'POST /api/v1/companies': () => json(409, { error: 'A company with this name already exists.' }),
    })
    renderAt('/companies')
    const form = await screen.findByRole('form', { name: 'Add a company' })
    await userEvent.type(within(form).getByLabelText('Company name'), 'Acme Energy plc')
    await userEvent.click(within(form).getByRole('button', { name: 'Add company' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('A company with this name already exists.')
  })
})

describe('company page', () => {
  it('shows reports with a link to the PDF', async () => {
    fakeApi(['Viewer'], { 'GET /api/v1/companies': () => json(200, [acme]), 'GET /api/v1/companies/c1': () => json(200, detail) })
    renderAt('/companies/c1')
    expect(await screen.findByRole('heading', { name: 'Acme Energy plc' })).toBeInTheDocument()
    expect(screen.getByText('Energy · GB · Registry 01234567')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open PDF' })).toHaveAttribute('href', '/api/v1/reports/r1/file')
    expect(screen.queryByRole('form', { name: 'Upload a report' })).not.toBeInTheDocument()
  })

  it('uploads a report as a form with the file', async () => {
    let sent: FormData | undefined
    fakeApi(['Analyst'], {
      'GET /api/v1/companies': () => json(200, [acme]),
      'GET /api/v1/companies/c1': () => json(200, { ...detail, reports: [] }),
      'POST /api/v1/companies/c1/reports': (init) => { sent = init?.body as FormData; return json(201, detail.reports[0]) },
    })
    renderAt('/companies/c1')
    const form = await screen.findByRole('form', { name: 'Upload a report' })
    await userEvent.type(within(form).getByLabelText('Report title'), 'Annual report 2025')
    await userEvent.clear(within(form).getByLabelText('Year'))
    await userEvent.type(within(form).getByLabelText('Year'), '2025')
    const pdf = new File(['%PDF-1.7'], 'report.pdf', { type: 'application/pdf' })
    await userEvent.upload(within(form).getByLabelText(/PDF \(up to 50 MB/), pdf)
    await userEvent.click(within(form).getByRole('button', { name: 'Upload report' }))
    expect(await within(form).findByRole('status')).toHaveTextContent('Uploaded "Annual report 2025".')
    expect(sent?.get('title')).toBe('Annual report 2025')
    expect(sent?.get('year')).toBe('2025')
    expect((sent!.get('file') as File).name).toBe('report.pdf')
  })

  it('refuses a file over 50 MB before sending it', async () => {
    const f = fakeApi(['Analyst'], { 'GET /api/v1/companies': () => json(200, [acme]), 'GET /api/v1/companies/c1': () => json(200, detail) })
    renderAt('/companies/c1')
    const form = await screen.findByRole('form', { name: 'Upload a report' })
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: 50 * 1024 * 1024 + 1 })
    await userEvent.upload(within(form).getByLabelText(/PDF \(up to 50 MB/), big)
    expect(within(form).getByRole('alert')).toHaveTextContent('larger than 50 MB')
    expect(within(form).getByRole('button', { name: 'Upload report' })).toBeDisabled()
    expect(f).not.toHaveBeenCalledWith('/api/v1/companies/c1/reports', expect.anything())
  })

  it('explains a refused upload', async () => {
    fakeApi(['Analyst'], {
      'GET /api/v1/companies': () => json(200, [acme]),
      'GET /api/v1/companies/c1': () => json(200, detail),
      'POST /api/v1/companies/c1/reports': () => json(400, { error: 'The report has more than 400 pages.' }),
    })
    renderAt('/companies/c1')
    const form = await screen.findByRole('form', { name: 'Upload a report' })
    await userEvent.type(within(form).getByLabelText('Report title'), 'Big report')
    await userEvent.upload(within(form).getByLabelText(/PDF \(up to 50 MB/), new File(['%PDF'], 'b.pdf', { type: 'application/pdf' }))
    await userEvent.click(within(form).getByRole('button', { name: 'Upload report' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('The report has more than 400 pages.')
  })
})
