import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import { ApiStatus } from './ApiStatus'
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
  const { session, signOut } = useSession()
  const me = session.state === 'signed-in' ? session.me : null
  const [companies] = useLoad<CompanySummary[]>('/api/v1/companies', COMPANIES_CHANGED)
  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Main">
        <div className="brand">
          <span className="brand-mark">{icon('M6 12.5l4 4L18 8')}</span>
          ESG Claim Checker
        </div>
        <button type="button" className="search" disabled title="Search arrives with the first checks">
          Search or go to <span className="kbd">⌘K</span>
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
      <div className="main">
        <header className="topbar">
          <span>{title}</span>
          <span className="topbar-right"><ThemeSwitch /><ApiStatus /></span>
        </header>
        <main className={wide ? 'content wide' : 'content'}>{children}</main>
      </div>
    </div>
  )
}
