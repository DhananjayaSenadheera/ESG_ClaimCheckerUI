import { useState } from 'react'
import { canSignOff, removeExplanation, VERDICTS, type CheckView, type ClaimResult } from '../api/checks'
import { useSession } from '../auth/session'
import { DataTable } from '../components/DataTable'
import { PageLink } from './PageLink'
import { useViewer } from './viewerContext'
import { BandPills, ScoreValue } from './FixFirst'

const verdictLabel = (v: string) => VERDICTS.find((x) => x.verdict === v)?.label ?? v

const RELATION: Record<string, string> = { Supports: 'Supports', Contradicts: 'Contradicts', Partial: 'Partly' }
const SOURCE: Record<string, string> = { Sbti: 'SBTi target dashboard', EtsRegistry: 'Emissions trading registry', Asa: 'ASA ruling', Cma: 'CMA case', Report: 'Report' }
const OUTCOME: Record<string, string> = { Met: 'Met', Failed: 'Failed', NotTestable: 'Not testable' }
/** Failed rules first, then the ones that could not be tested. */
const ORDER = ['Failed', 'NotTestable', 'Met']
const LABEL_HINT: Record<string, string> = {
  Observed: 'Read from the report: the quote was found on its page.',
  Inferred: 'The quote could not be found on its page, so the claim is not treated as read from the report.',
}


type Row = { n: number; c: ClaimResult }

/** Every claim of a finished check in the shared table; each row opens to its quote, evidence and rule tests. */
/** How the verifier left a claim's summary: for the table's filter. */
const summaryState = (c: ClaimResult) =>
  c.explanationCheck?.removed ? 'Removed' : c.explanationCheck?.flag ? 'Flagged' : c.explanationCheck?.verified ? 'Verified' : c.explanation ? 'Not verified' : 'None'

export function CheckResults({ check, onChanged }: { check: CheckView; onChanged?: () => void }) {
  const { session } = useSession()
  const viewer = useViewer()
  const reviewer = session.state === 'signed-in' && canSignOff(session.me.roles) && check.state === 'ReadyForSignOff'
  const rows: Row[] = check.claims.map((c, i) => ({ n: i + 1, c }))
  const failed = (c: ClaimResult) => c.rules.filter((r) => r.outcome === 'Failed').length
  return (
    <section aria-label="Claims">
      <DataTable<Row>
        label="All claims found in the report"
        rows={rows}
        rowKey={(r) => String(r.n)}
        initialSort={{ key: 'page', dir: 'asc' }}
        expand={(r) => <ClaimDetail claim={r.c} reportId={check.reportId} checkId={check.id} canRemove={reviewer} onChanged={onChanged} />}
        expandLabel={(r) => `Show details for: ${r.c.claim}`}
        onExpand={(r) => viewer?.openClaim(r.c.key, r.c.page)}
        empty="The report has no environmental claims to check."
        columns={[
          {
            key: 'claim', header: 'Claim', value: (r) => `${r.c.claim} ${r.c.quote}`, filter: 'text',
            cell: (r) => <PageLink reportId={check.reportId} page={r.c.page} claimKey={r.c.key} className="claim-text claim-open">{r.c.claim}</PageLink>,
          },
          { key: 'page', header: 'Page', value: (r) => r.c.page, align: 'right', width: '64px', cell: (r) => <PageLink reportId={check.reportId} page={r.c.page} claimKey={r.c.key} /> },
          { key: 'type', header: 'Type', value: (r) => r.c.claimType, filter: 'select', width: '120px', cell: (r) => r.c.claimType },
          {
            key: 'verdict', header: 'Verdict', value: (r) => r.c.verdict, filter: 'select', optionLabel: verdictLabel, width: '160px',
            cell: (r) => <span className={`pill v-${r.c.verdict}`}>{verdictLabel(r.c.verdict)}</span>,
          },
          { key: 'label', header: 'Fact label', value: (r) => r.c.factLabel, filter: 'select', width: '120px', cell: (r) => <span title={LABEL_HINT[r.c.factLabel]}>{r.c.factLabel}</span> },
          { key: 'evidence', header: 'Evidence', value: (r) => r.c.evidence.length, align: 'right', width: '96px', cell: (r) => r.c.evidence.length },
          {
            key: 'summary', header: 'Summary', value: (r) => summaryState(r.c), filter: 'select', width: '120px',
            cell: (r) => { const s = summaryState(r.c); return s === 'Flagged' ? <span className="pill tone-bad">Flagged</span> : s === 'Verified' ? <span className="pill tone-ok">Verified</span> : <span className="form-hint">{s}</span> },
          },
          ...(check.claims.some((c) => c.score) ? [
            { key: 'score', header: 'Score', value: (r: Row) => r.c.score?.value ?? -1, align: 'right' as const, width: '84px', cell: (r: Row) => <ScoreValue c={r.c} /> },
            {
              key: 'band', header: 'Band', value: (r: Row) => (r.c.score ? (r.c.score.prohibitedInEu ? `${r.c.score.band} · EU prohibited` : r.c.score.band) : 'None'),
              filter: 'select' as const, width: '170px', cell: (r: Row) => <BandPills c={r.c} />,
            },
          ] : []),
          { key: 'failed', header: 'Rules failed', value: (r) => failed(r.c), align: 'right', width: '110px', cell: (r) => failed(r.c) },
        ]}
      />
    </section>
  )
}

function ClaimDetail({ claim, reportId, checkId, canRemove, onChanged }: {
  claim: ClaimResult; reportId: string; checkId: string; canRemove: boolean; onChanged?: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const flag = claim.explanationCheck?.flag

  async function remove() {
    setBusy(true); setError(null)
    const res = await removeExplanation(checkId, claim.key)
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    onChanged?.()
  }

  return (
    <div className="claim-detail-body">
      <blockquote className="quote">“{claim.quote}”</blockquote>
      <p className="detail-line">
        <PageLink reportId={reportId} page={claim.page} claimKey={claim.key}>Show page {claim.page} in the report</PageLink>
        <span className="form-hint"> · {claim.reason}</span>
      </p>
      {claim.explanation && flag ? (
        <div className="explain-box flagged" role="group" aria-label="Flagged summary">
          <p><strong>Summary.</strong> {claim.explanation}</p>
          <p className="flag-note"><strong>Flagged by the verifier:</strong> {flag}</p>
          {canRemove && (
            <p className="flag-actions">
              <button type="button" className="btn small" disabled={busy} onClick={() => void remove()}>Remove this summary</button>
              <span className="form-hint">It will not be shown or exported. The verdict and evidence stay.</span>
            </p>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
      ) : claim.explanation ? (
        <p className="explain-box"><strong>Summary.</strong> {claim.explanation}
          {claim.explanationCheck?.verified && <span className="form-hint"> · Checked by the verifier.</span>}</p>
      ) : claim.explanationCheck?.removed ? (
        <p className="form-hint">A reviewer removed the summary after the verifier flagged it: {flag}</p>
      ) : <p className="form-hint">No summary for this claim yet.</p>}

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
                <p className="form-hint">{e.reason}{' '}
                  {e.page !== null
                    ? <PageLink reportId={reportId} page={e.page}>Page {e.page}</PageLink>
                    : <span className="source-tag">{SOURCE[e.source] ?? e.source}</span>}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h3 className="detail-title">Rule tests</h3>
      <DataTable
        label="How this claim did on each rule"
        tools={false}
        rows={[...claim.rules].sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome))}
        rowKey={(r) => r.ruleCode}
        columns={[
          { key: 'code', header: 'Rule', width: '90px', cell: (r) => <span className="hash">{r.ruleCode}</span> },
          { key: 'outcome', header: 'Outcome', width: '120px', cell: (r) => <span className={`pill o-${r.outcome}`}>{OUTCOME[r.outcome] ?? r.outcome}</span> },
          { key: 'reason', header: 'Reason', cell: (r) => r.reason },
        ]}
      />
    </div>
  )
}
