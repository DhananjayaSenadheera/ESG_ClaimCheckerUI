import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { FINISHED, rankFixFirst, retryCheck, STEPS, useCheckProgress, VERDICTS, type CheckView, openFlags } from '../api/checks'
import { canEdit, useLoad } from '../api/companies'
import { useSession } from '../auth/session'
import { CheckResults } from './CheckResults'
import { CarbonClaims } from './CarbonClaims'
import { ReportFigures } from './ReportFigures'
import { FixFirst } from './FixFirst'
import { typing } from '../components/shortcutKeys'
import { ReportViewer } from './ReportViewer'
import { ViewerContext, type Focus } from './viewerContext'
import { SignOffPanel } from './SignOffPanel'
import { ReportCoverage } from './ReportCoverage'
import { usePageTitle } from '../components/pageTitle'
import { Loading } from '../components/Loading'

const formatTime = (iso: string) => new Date(iso).toLocaleString()

export function CheckPage() {
  const { id = '' } = useParams()
  // A retry starts the page afresh: new load, new progress stream.
  const [attempt, setAttempt] = useState(0)
  return <CheckBody key={`${id}-${attempt}`} id={id} onRetried={() => setAttempt((a) => a + 1)} />
}

function CheckBody({ id, onRetried }: { id: string; onRetried: () => void }) {
  const { session, refresh } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const [load, reload] = useLoad<CheckView>(`/api/v1/checks/${encodeURIComponent(id)}`)
  const ready = load.state === 'ready' ? load.data : null
  const progress = useCheckProgress(id, ready && FINISHED.includes(ready.state)
    ? { id, state: ready.state, failureReason: ready.failureReason, replayHash: ready.replayHash, finished: true }
    : null, reload)
  usePageTitle(ready?.subject ? `${ready.subject.company} check` : 'Check')
  const [focus, setFocus] = useState<Focus | null>(null)
  const openClaim = useCallback((key: string | null, page: number, evidence: number | null = null) => setFocus((f) => ({ key, page, evidence, nonce: (f?.nonce ?? 0) + 1 })), [])
  const pane = useRef<HTMLElement>(null)
  const reveal = useCallback(() => {
    const is = (query: string) => window.matchMedia?.(query).matches ?? false
    if (is('(max-width: 1100px)')) pane.current?.scrollIntoView({ block: 'start', behavior: is('(prefers-reduced-motion: reduce)') ? 'auto' : 'smooth' })
  }, [])
  const viewer = useMemo(() => ({ focus, openClaim: (key: string, page: number, evidence?: number | null) => openClaim(key, page, evidence), openPage: (page: number) => openClaim(null, page), reveal }), [focus, openClaim, reveal])
  // n / p: next and previous claim on the "Fix this first" list, opened in the report pane.
  const claimsForKeys = load.state === 'ready' ? load.data.claims : null
  useEffect(() => {
    if (!claimsForKeys) return
    const ranked = rankFixFirst(claimsForKeys)
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e) || (e.key !== 'n' && e.key !== 'p') || ranked.length === 0) return
      const at = ranked.findIndex((c) => c.key === focus?.key)
      const next = e.key === 'n' ? (at + 1) % ranked.length : (at <= 0 ? ranked.length - 1 : at - 1)
      openClaim(ranked[next].key, ranked[next].page)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [claimsForKeys, focus?.key, openClaim])
  // The pinned heading's height, so the report pane can sit right under it.
  const head = useRef<HTMLElement>(null)
  const [headHeight, setHeadHeight] = useState(0)
  useLayoutEffect(() => {
    const el = head.current
    if (!el) return
    const measure = () => setHeadHeight(el.offsetHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  })
  const [retryError, setRetryError] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)

  // When the check finishes, load the full result once.
  const finishedNow = progress?.finished && ready && !FINISHED.includes(ready.state)
  useEffect(() => { if (finishedNow) reload() }, [finishedNow, reload])
  // The session can end while the check runs: sign in first.
  const signedOut = load.state === 'error' && load.status === 401
  useEffect(() => { if (signedOut) void refresh() }, [signedOut, refresh])

  if (load.state === 'loading') return <div className="check-pad"><Loading label="Loading the check…" lines={6} /></div>
  if (load.state === 'error') return <div className="check-pad"><h1 className="title">Claim Check</h1><p className="form-error" role="alert">{load.error}</p><button type="button" className="btn" onClick={onRetried}>Try again</button></div>

  const check = load.data
  const state = progress?.state ?? check.state
  const failed = state === 'Failed'
  const current = STEPS.findIndex((s) => s.state === (failed ? check.failedStep : state))

  async function retry() {
    setRetrying(true); setRetryError(null)
    const res = await retryCheck(check.id)
    setRetrying(false)
    if (!res.ok) { setRetryError(res.error); return }
    onRetried()
  }

  // Finished and sealed: waiting for a reviewer, signed off or sent back.
  const done = ['ReadyForSignOff', 'SignedOff', 'SentBack'].includes(state)

  const subject = check.subject
  const showReport = done && check.claims.length > 0
  const stateLabel = failed ? 'Failed' : state === 'SignedOff' ? 'Signed off' : state === 'SentBack' ? 'Sent back' : done ? 'Ready for sign-off' : 'Running'
  return (
    <ViewerContext.Provider value={showReport ? viewer : null}>
    <div className="check-page" style={{ ['--check-head' as string]: `${headHeight}px` }}>
      <header className="check-head" ref={head}>
        <p className="crumbs">
          <Link className="link" to="/checks">Checks</Link>
          {subject && <> / <Link className="link" to={`/companies/${subject.companyId}`}>{subject.company}</Link></>}
          {subject && <> / {subject.report}</>}
        </p>
        <div className="check-title-row">
          <h1 className="title check-title">Claim Check{subject && <span className="check-subject"> – {subject.company}</span>}</h1>
          <span className={`pill check-state s-${state}`}>{stateLabel}</span>
          {subject && done && <Link className="btn small check-compare" to={`/compare?company=${subject.companyId}&b=${check.id}`}>Compare with another check</Link>}
        </div>
        <p className="check-meta">
          {subject && <span>{subject.report} ({subject.year})</span>}
          <span>Started {formatTime(check.startedAt)}</span>
          {check.completedAt && !failed && <span>Finished {formatTime(check.completedAt)}</span>}
          {done && <span>{check.claims.length} claims</span>}
        </p>
      </header>
      <div className={showReport ? 'check-split' : 'check-split single'}>
      <div className="check-left">

      {!done && <section className="card" aria-label="Progress">
        <div className="card-head"><span>Progress</span><span className="progress-status">{!failed && !done && <WorkingMark />}<span className="status" role="status">{failed ? 'Failed' : done ? 'Ready' : STEPS[Math.max(current, 0)]?.label ?? state}</span></span></div>
        {!done && <ol className="steps">
          {STEPS.map((s, i) => {
            const status = failed ? (i < current ? 'done' : i === current ? 'failed' : 'todo') : i < current || state === 'ReadyForSignOff' ? 'done' : i === current ? 'now' : 'todo'
            return (
              <li key={s.state} className={`step ${status}`} aria-current={status === 'now' ? 'step' : undefined}>
                <span className="step-n" aria-hidden="true">{status === 'done' ? '✓' : status === 'failed' ? '×' : i + 1}</span>
                <div><h3>{s.label}{status === 'failed' && <span className="step-stopped"> · stopped here</span>}</h3><p>{s.hint}</p></div>
              </li>
            )
          })}
        </ol>}
      </section>}

      {failed && (
        <div className="card notice-bad" role="alert">
          <p><strong>The check stopped.</strong> {progress?.failureReason ?? check.failureReason ?? 'No reason was given.'}</p>
          <p className="form-hint">Fix the cause, then retry. Steps that already finished are not done again.</p>
          {editor && <button type="button" className="btn primary" onClick={retry} disabled={retrying}>{retrying ? 'Retrying…' : 'Retry the check'}</button>}
          {retryError && <p className="form-error">{retryError}</p>}
        </div>
      )}

      {done && check.replayHash && <SignOffPanel checkId={check.id} state={check.state} flags={openFlags(check.claims)} onDecided={reload} />}
      {done && check.claims.length > 0 && <Summary check={check} onChanged={reload} />}
      {done && check.claims.length === 0 && <div className="empty">The report has no environmental claims to check.</div>}
      </div>
      {showReport && (
        <aside ref={pane} className="check-right" aria-label="Report pane">
          <ReportViewer check={check} focus={focus} onSelect={openClaim} />
        </aside>
      )}
      </div>
    </div>
    </ViewerContext.Provider>
  )
}

function Summary({ check, onChanged }: { check: CheckView; onChanged: () => void }) {
  return (
    <>
      <h2 className="section-title">Verdicts</h2>
      <ul className="tally" aria-label="Verdicts">
        {VERDICTS.map((v) => (
          <VerdictCard key={v.verdict} verdict={v.verdict} label={v.label} count={check.claims.filter((c) => c.verdict === v.verdict).length} />
        ))}
      </ul>
      <p className="form-hint">The result is sealed, so it can be replayed and checked later. Open a claim to see its quote, evidence and rule tests.</p>
      <FixFirst check={check} />
      <CarbonClaims check={check} />
      <ReportFigures check={check} />
      <CheckResults check={check} onChanged={onChanged} />
      <ReportCoverage reportId={check.reportId} />
    </>
  )
}

/** Verdicts a reviewer must look at: their card draws the eye when it has claims. */
const NEEDS_ATTENTION = new Set(['Contradicted', 'NotSupported'])

function VerdictCard({ verdict, label, count }: { verdict: string; label: string; count: number }) {
  const alert = count > 0 && NEEDS_ATTENTION.has(verdict)
  return (
    <li className={`tally-item v-${verdict}${count === 0 ? ' zero' : ''}${alert ? ' attention' : ''}`}>
      <span className="tally-n">{count.toLocaleString()}</span>
      <span className="tally-label">{label}</span>
      {alert && <span className="tally-flag">Needs attention</span>}
    </li>
  )
}

/** A turning, breathing star shown while a step runs, so the page plainly looks busy. Hidden from screen readers. */
function WorkingMark() {
  return (
    <svg className="working-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      {[0, 45, 90, 135].map((r) => <rect key={r} x="10.6" y="1.5" width="2.8" height="21" rx="1.4" transform={`rotate(${r} 12 12)`} />)}
    </svg>
  )
}
