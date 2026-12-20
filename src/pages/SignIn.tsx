import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { api } from '../api/client'
import { useSession } from '../auth/session'

export function SignIn() {
  const { session, refresh } = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as { from?: string; notice?: string } | null
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (session.state === 'signed-in') return <Navigate to={state?.from ?? '/'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await api('/api/v1/auth/sign-in', { method: 'POST', body: { email, password, code } })
    if (res.ok) {
      await refresh()
      navigate(state?.from ?? '/', { replace: true })
      return
    }
    setBusy(false)
    setCode('')
    setError(res.error)
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit} noValidate>
        <h1 className="auth-title">Sign in to the ESG Claim Checker</h1>
        {state?.notice && <p className="form-notice" role="status">{state.notice}</p>}
        <label className="field">Email
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">Password
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="field">Code from your authenticator app
          <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="btn primary" disabled={busy || !email || !password || code.length !== 6}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="form-hint">No account? Ask an admin for an invite.</p>
      </form>
    </div>
  )
}
