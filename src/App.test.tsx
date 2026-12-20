import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { fetchApiHealth, HEALTH_RECHECK_MS } from './api/health'
import { ApiStatus, ApiStatusView } from './components/ApiStatus'

function renderAt(path: string) {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

afterEach(() => vi.unstubAllGlobals())

describe('shell', () => {
  it('shows every main section in the sidebar', () => {
    renderAt('/')
    for (const label of ['Home', 'Checks', 'Companies', 'Evidence', 'Rule sets', 'Sign-off', 'Settings']) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  it('marks the current page as active', () => {
    renderAt('/evidence')
    expect(screen.getByRole('link', { name: 'Evidence' })).toHaveClass('active')
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveClass('active')
  })

  it('shows a not-found page for unknown paths', () => {
    renderAt('/nope')
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })

  it('keeps actions disabled until the API supports them', () => {
    renderAt('/')
    expect(screen.getByRole('button', { name: 'Upload report' })).toBeDisabled()
  })
})

describe('API status', () => {
  const res = (status: number, body: string) => new Response(body, { status })

  it('is ok only when /health answers 200 Healthy', async () => {
    expect(await fetchApiHealth(vi.fn().mockResolvedValue(res(200, 'Healthy')))).toBe('ok')
  })

  it.each([
    ['an unhealthy answer', vi.fn().mockResolvedValue(res(503, 'Unhealthy'))],
    ['a 200 that is not Healthy', vi.fn().mockResolvedValue(res(200, 'Degraded'))],
    ['a network error', vi.fn().mockRejectedValue(new Error('offline'))],
  ])('is down on %s', async (_name, f) => {
    expect(await fetchApiHealth(f)).toBe('down')
  })

  it('tells people what it is doing in each state', () => {
    const { rerender } = render(<ApiStatusView health="checking" />)
    expect(screen.getByRole('status')).toHaveTextContent('Checking API…')
    rerender(<ApiStatusView health="down" />)
    expect(screen.getByRole('status')).toHaveTextContent('API not reachable')
  })
})

describe('API status over time', () => {
  it('updates when the API comes back, without a reload', async () => {
    vi.useFakeTimers()
    const f = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(new Response('Healthy', { status: 200 }))
    vi.stubGlobal('fetch', f)
    render(<ApiStatus />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('status')).toHaveTextContent('API not reachable')
    await act(async () => { await vi.advanceTimersByTimeAsync(HEALTH_RECHECK_MS) })
    expect(screen.getByRole('status')).toHaveTextContent('API connected')
    vi.useRealTimers()
  })
})
