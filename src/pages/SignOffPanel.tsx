import { useEffect, useState } from 'react'
import { canSignOff, decideSignOff, type SignOffState } from '../api/checks'
import { useLoad } from '../api/companies'
import { useSession } from '../auth/session'
import { DataTable } from '../components/DataTable'

const when = (iso: string) => new Date(iso).toLocaleString()

/** Sign-off on the check page: the decision box for reviewers, the history, and the PDF once signed off. */
export function SignOffPanel({ checkId, state, flags, onDecided }: { checkId: string; state: string; flags: number; onDecided: () => void }) {
  const { session } = useSession()
  const reviewer = session.state === 'signed-in' && canSignOff(session.me.roles)
  const [load, reload] = useLoad<SignOffState>(`/api/v1/checks/${encodeURIComponent(checkId)}/sign-off`)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The browser asks first when the page is closed or reloaded with a note that was not sent.
  const unsent = note.trim() !== ''
  useEffect(() => {
    if (!unsent) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [unsent])

  async function decide(decision: 'SignedOff' | 'SentBack') {
    if (decision === 'SentBack' && !note.trim()) { setError('Say why the check is sent back.'); return }
    setBusy(true); setError(null)
    const res = await decideSignOff(checkId, decision, note)
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    setNote('')
    reload()
    onDecided()
  }

  if (load.state !== 'ready') return null
  const s = load.data
  return (
    <section className="card signoff" aria-label="Sign-off">
      <div className="card-head">
        <span>Sign-off</span>
        <span className={`pill ${state === 'SignedOff' ? 'tone-ok' : state === 'SentBack' ? 'tone-bad' : 'tone-warn'}`}>
          {state === 'SignedOff' ? 'Signed off' : state === 'SentBack' ? 'Sent back' : 'Waiting for a reviewer'}
        </span>
      </div>
      <div className="signoff-body">
        {state === 'SignedOff' && (
          <p className="signoff-export">
            <a className="btn primary" href={`/api/v1/checks/${encodeURIComponent(checkId)}/report.pdf`}>Download the PDF report</a>
            <span className="form-hint">Only signed-off checks can be exported.</span>
          </p>
        )}
        {state === 'ReadyForSignOff' && !reviewer && <p className="form-hint">A reviewer or admin signs off this check. Nothing can be exported before then.</p>}
        {state === 'ReadyForSignOff' && reviewer && !s.canDecide && <p className="form-hint">{s.whyNot}</p>}
        {state === 'ReadyForSignOff' && reviewer && s.canDecide && (
          <div className="signoff-form">
            {flags > 0 && (
              <p className="flag-note" role="status">
                The verifier flagged {flags} {flags === 1 ? 'summary' : 'summaries'}. Open the claims marked “Flagged”, and remove each summary
                before signing off, or send the check back.
              </p>
            )}
            <label className="field">Note for the record (required to send back)
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={4000} placeholder="For example: claim 3 needs the base year." />
            </label>
            <div className="signoff-actions">
              <button type="button" className="btn primary" disabled={busy || flags > 0} onClick={() => void decide('SignedOff')}>Sign off</button>
              <button type="button" className="btn" disabled={busy} onClick={() => void decide('SentBack')}>Send back</button>
            </div>
          </div>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {s.history.length > 0 && (
          <DataTable label="Sign-off decisions so far" tools={false} rows={s.history} rowKey={(h) => h.at} columns={[
            { key: 'decision', header: 'Decision', width: '140px', cell: (h) => <span className={`pill ${h.decision === 'SignedOff' ? 'tone-ok' : 'tone-bad'}`}>{h.decision === 'SignedOff' ? 'Signed off' : 'Sent back'}</span> },
            { key: 'by', header: 'By', width: '240px', cell: (h) => h.by },
            { key: 'at', header: 'When', width: '200px', cell: (h) => when(h.at) },
            { key: 'note', header: 'Note', cell: (h) => h.note ?? '—' },
          ]} />
        )}
      </div>
    </section>
  )
}
