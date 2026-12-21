import { VERDICTS, type CheckView, type ClaimResult } from '../api/checks'
import { DataTable } from '../components/DataTable'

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

const pdfPage = (reportId: string, page: number) => `/api/v1/reports/${encodeURIComponent(reportId)}/file#page=${page}`

type Row = { n: number; c: ClaimResult }

/** Every claim of a finished check in the shared table; each row opens to its quote, evidence and rule tests. */
export function CheckResults({ check }: { check: CheckView }) {
  const rows: Row[] = check.claims.map((c, i) => ({ n: i + 1, c }))
  const failed = (c: ClaimResult) => c.rules.filter((r) => r.outcome === 'Failed').length
  return (
    <section aria-label="Claims">
      <DataTable<Row>
        label="Claims"
        rows={rows}
        rowKey={(r) => String(r.n)}
        initialSort={{ key: 'page', dir: 'asc' }}
        expand={(r) => <ClaimDetail claim={r.c} reportId={check.reportId} />}
        expandLabel={(r) => `Show details for: ${r.c.claim}`}
        empty="The report has no environmental claims to check."
        columns={[
          {
            key: 'claim', header: 'Claim', value: (r) => `${r.c.claim} ${r.c.quote}`, filter: 'text',
            cell: (r) => <span className="claim-text">{r.c.claim}</span>,
          },
          { key: 'page', header: 'Page', value: (r) => r.c.page, align: 'right', width: '64px', cell: (r) => <a className="link" href={pdfPage(check.reportId, r.c.page)} target="_blank" rel="noopener">{r.c.page}</a> },
          { key: 'type', header: 'Type', value: (r) => r.c.claimType, filter: 'select', width: '120px', cell: (r) => r.c.claimType },
          {
            key: 'verdict', header: 'Verdict', value: (r) => r.c.verdict, filter: 'select', optionLabel: verdictLabel, width: '160px',
            cell: (r) => <span className={`pill v-${r.c.verdict}`}>{verdictLabel(r.c.verdict)}</span>,
          },
          { key: 'label', header: 'Fact label', value: (r) => r.c.factLabel, filter: 'select', width: '120px', cell: (r) => <span title={LABEL_HINT[r.c.factLabel]}>{r.c.factLabel}</span> },
          { key: 'evidence', header: 'Evidence', value: (r) => r.c.evidence.length, align: 'right', width: '96px', cell: (r) => r.c.evidence.length },
          { key: 'failed', header: 'Rules failed', value: (r) => failed(r.c), align: 'right', width: '110px', cell: (r) => failed(r.c) },
        ]}
      />
    </section>
  )
}

function ClaimDetail({ claim, reportId }: { claim: ClaimResult; reportId: string }) {
  return (
    <div className="claim-detail-body">
      <blockquote className="quote">“{claim.quote}”</blockquote>
      <p className="detail-line">
        <a className="link" href={pdfPage(reportId, claim.page)} target="_blank" rel="noopener">Open page {claim.page} of the report</a>
        <span className="form-hint"> · {claim.reason}</span>
      </p>
      {claim.explanation
        ? <p className="explain-box"><strong>In plain words.</strong> {claim.explanation}</p>
        : <p className="form-hint">No plain-words explanation for this claim yet.</p>}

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
                    ? <a className="link" href={pdfPage(reportId, e.page)} target="_blank" rel="noopener">Page {e.page}</a>
                    : <span className="source-tag">{SOURCE[e.source] ?? e.source}</span>}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h3 className="detail-title">Rule tests</h3>
      <DataTable
        label="Rule tests"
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
