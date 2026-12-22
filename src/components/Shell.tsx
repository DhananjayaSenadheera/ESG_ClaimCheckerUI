import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import { ApiStatus } from './ApiStatus'
import { SearchDialog } from './SearchDialog'
import { Shortcuts } from './Shortcuts'
import { usePageTitle } from './pageTitle'
import { OPEN_SEARCH } from './shortcutKeys'
import { ThemeSwitch } from './ThemeSwitch'
import { NAV } from './nav'
import { useSession } from '../auth/session'
import { COMPANIES_CHANGED, useLoad, type CompanySummary } from '../api/companies'

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)


/** The app frame. `wide` gives the page the full width with no padding, for workspaces such as the check page. */
export function Shell({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  usePageTitle(title)
  const { session, signOut } = useSession()
  const me = session.state === 'signed-in' ? session.me : null
  const [companies] = useLoad<CompanySummary[]>('/api/v1/companies', COMPANIES_CHANGED)
  // On small screens the menu is a drawer, opened from the top bar. On wide screens it is always there and `menu` does nothing.
  const [menu, setMenu] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const sidebar = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!menu) return
    const opener = menuButton.current
    sidebar.current?.querySelector<HTMLElement>('.side-close')?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    const wide = window.matchMedia?.('(min-width: 901px)')
    const onWide = () => setMenu(false)
    window.addEventListener('keydown', onKey)
    wide?.addEventListener('change', onWide)
    return () => { window.removeEventListener('keydown', onKey); wide?.removeEventListener('change', onWide); opener?.focus() }
  }, [menu])

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to the content</a>
      <Shortcuts />
      <SearchDialog />
      {menu && <div className="side-backdrop" onClick={() => setMenu(false)} />}
      <aside ref={sidebar} id="menu" className={menu ? 'sidebar open' : 'sidebar'} aria-label="Main"
        onClick={(e) => { if ((e.target as Element).closest('a, .search')) setMenu(false) }}>
        <div className="brand">
          <span className="brand-mark">{icon('M6 12.5l4 4L18 8')}</span>
          ESG Claim Checker
          <button type="button" className="side-close" aria-label="Close the menu" onClick={() => setMenu(false)}>{icon('M6 6l12 12M18 6L6 18')}</button>
        </div>
        <button type="button" className="search" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH))}>
          Search or go to <span className="kbd" aria-hidden="true">⌘K</span>
        </button>
        <nav className="nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}>
              {icon(n.d)}
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="side-section">
          <h2>Companies</h2>
          {companies.state === 'ready' && companies.data.length === 0 && <div>No companies yet.</div>}
          {companies.state === 'error' && <div>Companies could not be loaded.</div>}
          {companies.state === 'ready' && companies.data.slice(0, 8).map((c) => (
            <Link key={c.id} className="side-company" to={`/companies/${c.id}`}>{c.name}</Link>
          ))}
          {companies.state === 'ready' && companies.data.length > 8 && <Link className="side-company" to="/companies">All {companies.data.length} companies</Link>}
        </div>
        {me && (
          <div className="side-user">
            <div className="side-user-email" title={me.email}>{me.email}</div>
            <div className="side-user-role">{me.roles.join(', ')}</div>
            <button type="button" className="side-signout" onClick={() => void signOut()}>Sign out</button>
          </div>
        )}
      </aside>
      <div className="main" inert={menu}>
        <header className="topbar">
          <span className="topbar-title">
            <button ref={menuButton} type="button" className="btn small icon menu-button" aria-label="Open the menu" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(true)}>{icon('M4 7h16M4 12h16M4 17h16')}</button>
            {title}
          </span>
          <span className="topbar-right">
            <button type="button" className="btn small icon shortcuts-button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"
              onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' }))}>?</button>
            <ThemeSwitch /><ApiStatus />
          </span>
        </header>
        <main id="main" tabIndex={-1} className={wide ? 'content wide' : 'content'}>{children}</main>
      </div>
    </div>
  )
}
