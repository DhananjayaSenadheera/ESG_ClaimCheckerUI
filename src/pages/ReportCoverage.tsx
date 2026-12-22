import { useState } from 'react'
import { approachLabel, kindLabel, readBoundary, type Boundary } from '../api/boundary'
import { canEdit, useLoad } from '../api/companies'
import { useSession } from '../auth/session'
import { PageLink } from './PageLink'

/** What the report says it covers: the businesses in, those left out, each with its page. */
export function ReportCoverage({ reportId }: { reportId: string }) {
  const [load, reload] = useLoad<Boundary | undefined>(`/api/v1/reports/${encodeURIComponent(reportId)}/boundary`)
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function read() {
    setBusy(true); setError(null)
    const res = await readBoundary(reportId)
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    reload()
  }

  let body: React.ReactNode
  if (load.state === 'loading') body = <p className="form-hint" role="status">Loading…</p>
  else if (load.state === 'error') body = <p className="form-error" role="alert">{load.error}</p>
  else if (!load.data) {
    body = (
      <div className="coverage-empty">
        <p className="form-hint">Not read yet. It is read after each check.</p>
        {editor && <button type="button" className="btn small" disabled={busy} onClick={() => void read()}>{busy ? 'Reading…' : 'Read it now'}</button>}
      </div>
    )
  } else if (!load.data.found) {
    body = <p className="form-hint">The report does not say on its own pages which businesses it covers. Many companies put this in a separate "basis of reporting" document.</p>
  } else {
    const b = load.data
    body = (
      <>
        {b.summary && <p className="coverage-summary">{b.summary}</p>}
        <dl className="coverage-facts">
          <dt>How it decides what is in</dt><dd>{approachLabel[b.approach] ?? b.approach}</dd>
        </dl>
        <div className="coverage-grid">
          <div>
            <h4 className="detail-title">Covered</h4>
            {b.included.length === 0 ? <p className="form-hint">Not listed.</p> : (
              <ul className="coverage-list">
                {b.included.map((i) => <li key={`${i.name}|${i.page}`}><span>{i.name}</span><PageLink reportId={reportId} page={i.page}>p. {i.page}</PageLink></li>)}
              </ul>
            )}
          </div>
          <div>
            <h4 className="detail-title">Left out</h4>
            {b.excluded.length === 0 ? <p className="form-hint">Nothing named.</p> : (
              <ul className="coverage-list">
                {b.excluded.map((i) => (
                  <li key={`${i.name}|${i.page}`}>
                    <span>{i.name}{i.kind && <span className="pill tone-warn coverage-kind">{kindLabel[i.kind] ?? i.kind}</span>}</span>
                    <PageLink reportId={reportId} page={i.page}>p. {i.page}</PageLink>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <p className="form-hint">Read from the report's own words. Evidence about a business that is left out, such as a joint venture's ads, is not evidence about this report.</p>
      </>
    )
  }

  return (
    <section className="card coverage" aria-labelledby="coverage-head">
      <div className="card-head"><span id="coverage-head">What this report covers</span></div>
      <div className="coverage-body">{body}{error && <p className="form-error" role="alert">{error}</p>}</div>
    </section>
  )
}
