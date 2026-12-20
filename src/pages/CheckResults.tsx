import { useState } from 'react'
import { VERDICTS, type CheckView, type ClaimResult } from '../api/checks'

const verdictLabel = (v: string) => VERDICTS.find((x) => x.verdict === v)?.label ?? v

const RELATION: Record<string, string> = { Supports: 'Supports', Contradicts: 'Contradicts', Partial: 'Partly' }
const OUTCOME: Record<string, string> = { Met: 'Met', Failed: 'Failed', NotTestable: 'Not testable' }
/** Failed rules first, then the ones that could not be tested. */
const ORDER = ['Failed', 'NotTestable', 'Met']
const LABEL_HINT: Record<string, string> = {
  Observed: 'Read from the report: the quote was found on its page.',
  Inferred: 'The quote could not be found on its page, so the claim is not treated as read from the report.',
}

const pdfPage = (reportId: string, page: number) => `/api/v1/reports/${encodeURIComponent(reportId)}/file#page=${page}`

/** Every claim of a finished check, filterable by verdict; each opens to its evidence and rule tests. */
export function CheckResults({ check }: { check: CheckView }) {
  const [filter, setFilter] = useState<string>('all')
  const [open, setOpen] = useState<number | null>(null)
  const shown = check.claims.map((c, i) => ({ c, i })).filter(({ c }) => filter === 'all' || c.verdict === filter)

  return (
    <section aria-label="Claims">
      <div className="tabs" role="tablist" aria-label="Filter by verdict">
        <Tab id="all" label="All" count={check.claims.length} filter={filter} onPick={setFilter} />
        {VERDICTS.map((v) => (
          <Tab key={v.verdict} id={v.verdict} label={v.label} count={check.claims.filter((c) => c.verdict === v.verdict).length} filter={filter} onPick={setFilter} />
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="empty">No claims with this verdict.</div>
      ) : (
        <table className="table claims">
          <thead><tr><th>Claim</th><th>Verdict</th><th className="num">Evidence</th><th className="num">Rules failed</th></tr></thead>
          <tbody>
            {shown.map(({ c, i }) => (
              <ClaimRow key={i} claim={c} reportId={check.reportId} open={open === i} onToggle={() => setOpen(open === i ? null : i)} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

function Tab({ id, label, count, filter, onPick }: { id: string; label: string; count: number; filter: string; onPick: (id: string) => void }) {
  return (
    <button type="button" role="tab" aria-selected={filter === id} className={`tab${filter === id ? ' active' : ''}`} onClick={() => onPick(id)} disabled={count === 0 && id !== 'all'}>
      {label} <span className="tab-n">{count}</span>
    </button>
  )
}

function ClaimRow({ claim, reportId, open, onToggle }: { claim: ClaimResult; reportId: string; open: boolean; onToggle: () => void }) {
  const failed = claim.rules.filter((r) => r.outcome === 'Failed')
  return (
    <>
      <tr className="claim-row">
        <td>
          <button type="button" className="claim-toggle" aria-expanded={open} onClick={onToggle}>{claim.claim}</button>
          <span className="claim-meta">p. {claim.page} · {claim.claimType} · <span title={LABEL_HINT[claim.factLabel]}>{claim.factLabel}</span></span>
        </td>
        <td><span className={`pill v-${claim.verdict}`}>{verdictLabel(claim.verdict)}</span></td>
        <td className="num">{claim.evidence.length}</td>
        <td className="num">{failed.length}</td>
      </tr>
      {open && (
        <tr className="claim-detail">
          <td colSpan={4}>
            <blockquote className="quote">“{claim.quote}”</blockquote>
            <p className="detail-line">
              <a className="link" href={pdfPage(reportId, claim.page)} target="_blank" rel="noopener">Open page {claim.page} of the report</a>
              <span className="form-hint"> · {claim.reason}</span>
            </p>

            <h3 className="detail-title">Evidence</h3>
            {claim.evidence.length === 0 ? (
              <p className="form-hint">No evidence linked to this claim in the sources checked.</p>
            ) : (
              <ul className="evidence-list">
                {claim.evidence.map((e, i) => (
                  <li key={i}>
                    <span className={`pill r-${e.relation}`}>{RELATION[e.relation] ?? e.relation}</span>
                    <div>
                      <p className="evidence-quote">“{e.quote}”</p>
                      <p className="form-hint">{e.reason} <a className="link" href={pdfPage(reportId, e.page)} target="_blank" rel="noopener">Page {e.page}</a></p>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <h3 className="detail-title">Rule tests</h3>
            <table className="table rules">
              <tbody>
                {[...claim.rules].sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome)).map((r) => (
                  <tr key={r.ruleCode}>
                    <td className="rule-code"><span className="hash">{r.ruleCode}</span></td>
                    <td><span className={`pill o-${r.outcome}`}>{OUTCOME[r.outcome] ?? r.outcome}</span></td>
                    <td>{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </td>
        </tr>
      )}
    </>
  )
}
