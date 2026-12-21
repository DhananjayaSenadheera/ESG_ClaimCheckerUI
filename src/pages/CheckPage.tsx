import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { FINISHED, retryCheck, STEPS, useCheckProgress, VERDICTS, type CheckView, openFlags } from '../api/checks'
import { canEdit, useLoad } from '../api/companies'
import { useSession } from '../auth/session'
import { CheckResults } from './CheckResults'
import { FixFirst } from './FixFirst'
import { ReportMap } from './ReportMap'
import { SignOffPanel } from './SignOffPanel'

const formatTime = (iso: string) => new Date(iso).toLocaleString()

export function CheckPage() {
  const { id = '' } = useParams()
  // A retry starts the page afresh: new load, new progress stream.
  const [attempt, setAttempt] = useState(0)
  return <CheckBody key={`${id}-${attempt}`} id={id} onRetried={() => setAttempt((a) => a + 1)} />
}

function CheckBody({ id, onRetried }: { id: string; onRetried: () => void }) {
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const [load, reload] = useLoad<CheckView>(`/api/v1/checks/${encodeURIComponent(id)}`)
  const ready = load.state === 'ready' ? load.data : null
  const progress = useCheckProgress(id, ready && FINISHED.includes(ready.state)
    ? { id, state: ready.state, failureReason: ready.failureReason, replayHash: ready.replayHash, finished: true }
    : null)
  const [retryError, setRetryError] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)

  // When the check finishes, load the full result once.
  const finishedNow = progress?.finished && ready && !FINISHED.includes(ready.state)
  useEffect(() => { if (finishedNow) reload() }, [finishedNow, reload])

  if (load.state === 'loading') return <p className="lead" role="status">Loading…</p>
  if (load.state === 'error') return <><h1 className="title">Check</h1><p className="form-error" role="alert">{load.error}</p></>

  const check = load.data
  const state = progress?.state ?? check.state
  const failed = state === 'Failed'
  const current = STEPS.findIndex((s) => s.state === state)

  async function retry() {
    setRetrying(true); setRetryError(null)
    const res = await retryCheck(check.id)
    setRetrying(false)
    if (!res.ok) { setRetryError(res.error); return }
    onRetried()
  }

  // Finished and sealed: waiting for a reviewer, signed off or sent back.
  const done = ['ReadyForSignOff', 'SignedOff', 'SentBack'].includes(state)

  return (
    <>
      <p className="crumbs"><Link className="link" to="/checks">Checks</Link> / {check.id.slice(0, 8)}</p>
      <h1 className="title">Claim check</h1>
      <p className="lead">Started {formatTime(check.startedAt)}{check.completedAt && !failed ? `, finished ${formatTime(check.completedAt)}` : ''}.</p>

      <section className="card" aria-label="Progress">
        <div className="card-head"><span>Progress</span><span className="status" role="status">{failed ? 'Failed' : done ? 'Ready' : STEPS[Math.max(current, 0)]?.label ?? state}</span></div>
        {!done && <ol className="steps">
          {STEPS.map((s, i) => {
            const status = failed ? (i < current ? 'done' : 'todo') : i < current || state === 'ReadyForSignOff' ? 'done' : i === current ? 'now' : 'todo'
            return (
              <li key={s.state} className={`step ${status}`} aria-current={status === 'now' ? 'step' : undefined}>
                <span className="step-n" aria-hidden="true">{status === 'done' ? '✓' : i + 1}</span>
                <div><h3>{s.label}</h3><p>{s.hint}</p></div>
              </li>
            )
          })}
        </ol>}
      </section>

      {failed && (
        <div className="card notice-bad" role="alert">
          <p><strong>The check stopped.</strong> {progress?.failureReason ?? check.failureReason ?? 'No reason was given.'}</p>
          <p className="form-hint">Fix the cause, then retry. Steps that already finished are not done again.</p>
          {editor && <button type="button" className="btn primary" onClick={retry} disabled={retrying}>{retrying ? 'Retrying…' : 'Retry the check'}</button>}
          {retryError && <p className="form-error">{retryError}</p>}
        </div>
      )}

      {done && check.replayHash && <SignOffPanel key={openFlags(check.claims)} checkId={check.id} state={check.state} flags={openFlags(check.claims)} onDecided={reload} />}
      {done && check.claims.length > 0 && <Summary check={check} onChanged={reload} />}
      {done && check.claims.length === 0 && <div className="empty">The report has no environmental claims to check.</div>}
    </>
  )
}

function Summary({ check, onChanged }: { check: CheckView; onChanged: () => void }) {
  return (
    <>
      <h2 className="section-title">{check.claims.length} claims</h2>
      <ul className="tally" aria-label="Verdicts">
        {VERDICTS.map((v) => (
          <li key={v.verdict} className={`tally-item v-${v.verdict}${check.claims.some((c) => c.verdict === v.verdict) ? '' : ' zero'}`}>
            <span className="tally-n">{check.claims.filter((c) => c.verdict === v.verdict).length}</span>
            <span>{v.label}</span>
          </li>
        ))}
      </ul>
      <p className="form-hint">Sealed as <span className="hash" title={check.replayHash ?? ''}>{check.replayHash?.slice(0, 12)}</span>. Open a claim to see its quote, evidence and rule tests.</p>
      <FixFirst check={check} />
      {check.claims.some((c) => c.score) && <ReportMap check={check} />}
      <CheckResults check={check} onChanged={onChanged} />
    </>
  )
}
