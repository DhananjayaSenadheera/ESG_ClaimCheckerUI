import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import QRCode from 'qrcode'
import { api } from '../api/client'

type Pending = { email: string; role: string; authenticatorKey: string; otpAuthUri: string }

export function AcceptInvite() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const [invite, setInvite] = useState<Pending | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    void api<Pending>(`/api/v1/invites/${encodeURIComponent(token)}`).then((res) => {
      if (!live) return
      if (res.ok) setInvite(res.data)
      else setLoadError(res.status === 404 ? 'This invite has expired or has already been used. Ask an admin for a new one.' : res.error)
    })
    return () => { live = false }
  }, [token])

  useEffect(() => {
    if (!invite) return
    let live = true
    QRCode.toDataURL(invite.otpAuthUri, { margin: 1, width: 192 }).then((url) => { if (live) setQr(url) }, () => { /* the key below still works */ })
    return () => { live = false }
  }, [invite])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password !== confirm) { setError('The two passwords do not match.'); return }
    setBusy(true)
    setError(null)
    const res = await api(`/api/v1/invites/${encodeURIComponent(token)}/accept`, { method: 'POST', body: { password, code } })
    if (res.ok) {
      navigate('/sign-in', { replace: true, state: { notice: 'Your account is ready. Sign in with your password and a new code.' } })
      return
    }
    setBusy(false)
    setCode('')
    setError(res.error)
  }

  if (loadError) {
    return <div className="auth-page"><div className="auth-card"><h1 className="auth-title">Invite not available</h1><p className="form-error" role="alert">{loadError}</p></div></div>
  }
  if (!invite) return <div className="auth-page"><p className="lead" role="status">Loading invite…</p></div>

  return (
    <div className="auth-page">
      <form className="auth-card wide" onSubmit={submit} noValidate>
        <h1 className="auth-title">Set up your account</h1>
        <p className="lead">{invite.email} · {invite.role}</p>

        <h2 className="auth-step">1. Add the Claim Checker to your authenticator app</h2>
        <div className="totp">
          {qr ? <img src={qr} alt="QR code for your authenticator app" width={192} height={192} /> : <div className="qr-placeholder" />}
          <div>
            <p className="form-hint">Scan the code, or type this key:</p>
            <code className="totp-key" aria-label="Authenticator key">{invite.authenticatorKey.match(/.{1,4}/g)?.join(' ')}</code>
          </div>
        </div>

        <h2 className="auth-step">2. Choose a password</h2>
        <label className="field">Password (12 characters or more)
          <input type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="field">Type it again
          <input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>

        <h2 className="auth-step">3. Enter the code your app shows</h2>
        <label className="field">6-digit code
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </label>

        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="btn primary" disabled={busy || password.length < 12 || !confirm || code.length !== 6}>
          {busy ? 'Setting up…' : 'Finish setup'}
        </button>
      </form>
    </div>
  )
}
