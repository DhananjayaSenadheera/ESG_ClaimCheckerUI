import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import { ApiStatus } from './ApiStatus'
import { NAV } from './nav'

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)


export function Shell({ title, children }: { title: string; children: ReactNode }) {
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
          <div>No companies yet.</div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <span>{title}</span>
          <ApiStatus />
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  )
}
