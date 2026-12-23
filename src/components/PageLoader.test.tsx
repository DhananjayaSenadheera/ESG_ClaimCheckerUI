import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { lazy } from 'react'
import { Link, MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { PageLoader } from './PageLoader'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('shows a placeholder, then the page', async () => {
  let arrive!: (m: { default: () => React.JSX.Element }) => void
  const Page = lazy(() => new Promise<{ default: () => React.JSX.Element }>((r) => { arrive = r }))
  render(<PageLoader><Page /></PageLoader>, { wrapper: MemoryRouter })
  expect(await screen.findByText('Opening the page')).toBeInTheDocument()
  arrive({ default: () => <p>Here</p> })
  expect(await screen.findByText('Here')).toBeInTheDocument()
})

it('offers to try again when the page cannot be fetched, and the next page still opens', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const Broken = lazy(() => Promise.reject(new Error('offline')))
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
