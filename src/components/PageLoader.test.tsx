import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { lazy } from 'react'
import { Link, MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { PageLoader } from './PageLoader'

afterEach(() => vi.restoreAllMocks())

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
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  rerender(<PageLoader key="b"><p>Next</p></PageLoader>)
  expect(screen.getByText('Next')).toBeInTheDocument()
})

it('opens the next company after one that failed, with the same loader', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  let broken = true
  const Company = () => { if (broken) throw new Error('bad data'); return <p>Company B</p> }
  render(<MemoryRouter initialEntries={['/companies/a']}><Link to="/companies/b">B</Link><PageLoader key="Company"><Company /></PageLoader></MemoryRouter>)
  expect(screen.getByRole('alert')).toBeInTheDocument()
  broken = false
  await userEvent.click(screen.getByRole('link', { name: 'B' }))
  expect(await screen.findByText('Company B')).toBeInTheDocument()
})
