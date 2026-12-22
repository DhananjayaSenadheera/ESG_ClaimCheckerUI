import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { SessionProvider } from './auth/SessionProvider'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
function openApp() {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === '/health') return new Response('Healthy')
    if (url === '/api/v1/me') return json(200, { email: 'me@example.test', roles: ['Viewer'] })
    return json(200, [])
  }))
  return render(<MemoryRouter initialEntries={['/nope']}><SessionProvider><App /></SessionProvider></MemoryRouter>)
}
afterEach(() => vi.unstubAllGlobals())
const main = () => document.querySelector('.main')!

describe('menu on small screens', () => {
  it('opens from the top bar, keeps the page behind it out of reach, and closes with Escape', async () => {
    openApp()
    const button = await screen.findByRole('button', { name: 'Open the menu' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(button)
    expect(document.getElementById('menu')).toHaveClass('open')
    expect(main()).toHaveAttribute('inert')
    expect(screen.getByRole('button', { name: 'Close the menu' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(document.getElementById('menu')).not.toHaveClass('open')
    expect(main()).not.toHaveAttribute('inert')
    expect(button).toHaveFocus()
  })

  it('closes when a page is chosen or search is opened', async () => {
    openApp()
    await userEvent.click(await screen.findByRole('button', { name: 'Open the menu' }))
    await userEvent.click(screen.getByRole('link', { name: 'Rule sets' }))
    expect(await screen.findByRole('heading', { name: 'Rule sets' })).toBeInTheDocument()
    expect(document.getElementById('menu')).not.toHaveClass('open')
    await userEvent.click(screen.getByRole('button', { name: 'Open the menu' }))
    await userEvent.click(screen.getByRole('button', { name: /Search or go to/ }))
    expect(document.getElementById('menu')).not.toHaveClass('open')
    expect(await screen.findByRole('combobox', { name: 'Search pages, companies and checks' })).toBeInTheDocument()
  })
})
