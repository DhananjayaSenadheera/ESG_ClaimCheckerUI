import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, Suspense, type ComponentType, type ReactNode } from 'react'
import { Link, MemoryRouter, useLocation } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { pageFile } from './pageFile'
import { PageLoader } from './PageLoader'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

/** A page file whose arrival the test decides. */
function controlled() {
  const waiting: { arrive: (page: ComponentType) => void; fail: (error: Error) => void }[] = []
  const load = vi.fn(() => new Promise<ComponentType>((arrive, fail) => { waiting.push({ arrive, fail }) }))
  return { load, waiting, Page: pageFile(load) }
}
const strict = ({ children }: { children: ReactNode }) => <StrictMode><MemoryRouter>{children}</MemoryRouter></StrictMode>
const Address = () => <p>Address {useLocation().search}</p>
const Here = () => <p>Here</p>

it('shows a placeholder, then the page as soon as its file is there', async () => {
  const { load, waiting, Page } = controlled()
  // React holds back whatever sets off a Suspense, for 0.3 seconds. Tests do not show that wait, so look for its cause.
  render(<PageLoader><Suspense fallback={<p>React waits</p>}><Page /></Suspense></PageLoader>, { wrapper: strict })
  expect(screen.queryByText('React waits')).not.toBeInTheDocument()
  expect(screen.getByText('Opening the page')).toBeInTheDocument()
  await act(async () => { waiting[0].arrive(Here) })
  expect(screen.getByText('Here')).toBeInTheDocument()
  expect(load).toHaveBeenCalledOnce()
})

it('opens a page that was opened before without a placeholder', async () => {
  const { load, waiting, Page } = controlled()
  const first = render(<PageLoader><Page /></PageLoader>, { wrapper: strict })
  await act(async () => { waiting[0].arrive(Here) })
  first.unmount()
  render(<PageLoader><Page /></PageLoader>, { wrapper: strict })
  expect(screen.getByText('Here')).toBeInTheDocument()
  expect(load).toHaveBeenCalledOnce()
})

it('uses one load for a page that is left and opened again before it arrives', async () => {
  const { load, waiting, Page } = controlled()
  const { rerender } = render(<PageLoader key="a"><Page /></PageLoader>, { wrapper: strict })
  rerender(<PageLoader key="b"><p>Other</p></PageLoader>)
  rerender(<PageLoader key="c"><Page /></PageLoader>)
  expect(screen.getByText('Opening the page')).toBeInTheDocument()
  await act(async () => { waiting[0].arrive(Here) })
  expect(screen.getByText('Here')).toBeInTheDocument()
  expect(load).toHaveBeenCalledOnce()
})

it('does not show a failure of a page that was left, and asks for the file again on the next visit', async () => {
  const { load, waiting, Page } = controlled()
  const { rerender } = render(<PageLoader key="a"><Page /></PageLoader>, { wrapper: strict })
  rerender(<PageLoader key="b"><p>Other</p></PageLoader>)
  await act(async () => { waiting[0].fail(new Error('offline')) })
  expect(screen.getByText('Other')).toBeInTheDocument()
  rerender(<PageLoader key="c"><Page /></PageLoader>)
  await act(async () => { waiting[1].arrive(Here) })
  expect(screen.getByText('Here')).toBeInTheDocument()
  expect(load).toHaveBeenCalledTimes(2)
})

it('keeps what was typed on a page from a file when its address changes', async () => {
  const { waiting, Page } = controlled()
  render(<><Link to="/?q=1">Next</Link><Address /><PageLoader><Page /></PageLoader></>, { wrapper: strict })
  await act(async () => { waiting[0].arrive(() => <input aria-label="Name" />) })
  await userEvent.type(screen.getByLabelText('Name'), 'abc')
  await userEvent.click(screen.getByRole('link', { name: 'Next' }))
  expect(screen.getByText('Address ?q=1')).toBeInTheDocument()
  expect(screen.getByLabelText('Name')).toHaveValue('abc')
})

it('offers to try again when the page cannot be fetched, and the next page still opens', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const Broken = pageFile(() => Promise.reject(new Error('offline')))
  const { rerender } = render(<PageLoader key="a"><Broken /></PageLoader>, { wrapper: MemoryRouter })
  expect(await screen.findByRole('alert')).toHaveTextContent('This page did not open')
  const reload = vi.fn()
  vi.stubGlobal('location', { reload })
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(reload).toHaveBeenCalledOnce()
  rerender(<PageLoader key="b"><p>Next</p></PageLoader>)
  expect(screen.getByText('Next')).toBeInTheDocument()
})

it.each([
  ['the next company', '/companies/a', '/companies/b'],
  ['the same page with other choices', '/compare?a=k1&b=k2', '/compare'],
])('opens %s after a page that failed, with the same loader', async (_, from, to) => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  let broken = true
  const Page = () => { if (broken) throw new Error('bad data'); return <p>Opened</p> }
  render(<MemoryRouter initialEntries={[from]}><Link to={to}>Next</Link><PageLoader key="page"><Page /></PageLoader></MemoryRouter>)
  expect(screen.getByRole('alert')).toBeInTheDocument()
  broken = false
  await userEvent.click(screen.getByRole('link', { name: 'Next' }))
  expect(await screen.findByText('Opened')).toBeInTheDocument()
})

it('keeps what was typed on a page that works when its address changes', async () => {
  render(<MemoryRouter><Link to="/?q=1">Next</Link><PageLoader><input aria-label="Name" /></PageLoader></MemoryRouter>)
  await userEvent.type(screen.getByLabelText('Name'), 'abc')
  await userEvent.click(screen.getByRole('link', { name: 'Next' }))
  expect(screen.getByLabelText('Name')).toHaveValue('abc')
})
