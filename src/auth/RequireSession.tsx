import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useSession } from './session'

/** Shows the page only to signed-in people; everyone else goes to sign-in and comes back after. */
export function RequireSession({ children }: { children: ReactNode }) {
  const { session, refresh } = useSession()
  const location = useLocation()

  if (session.state === 'loading') return <div className="auth-page"><p className="lead" role="status">Loading…</p></div>
  if (session.state === 'unavailable') {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1 className="auth-title">Can't reach the Claim Checker</h1>
          <p className="form-error" role="alert">{session.error}</p>
          <button type="button" className="btn" onClick={() => void refresh()}>Try again</button>
        </div>
      </div>
    )
  }
  if (session.state === 'signed-out') {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />
  }
  return <>{children}</>
}
