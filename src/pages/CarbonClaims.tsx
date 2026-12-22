import { OUTCOME, RULE_ORDER, type CheckView, type ClaimResult } from '../api/checks'
import { DataTable } from '../components/DataTable'
import { PageLink } from './PageLink'

/** The four carbon tests, in the order they are shown. */
const TESTS = [
  { code: 'CFP-1', header: 'Base year' },
  { code: 'CFP-2', header: 'Scope' },
  { code: 'CFP-3', header: 'Units' },
  { code: 'CFP-4', header: 'Offsets' },
] as const

const result = (c: ClaimResult, code: string) => c.rules.find((r) => r.ruleCode === code)
const failedNames = (c: ClaimResult) => TESTS.filter((t) => result(c, t.code)?.outcome === 'Failed').map((t) => t.header)
const failures = (c: ClaimResult) => failedNames(c).length

/** Claims about greenhouse gas emissions with their own four tests. Nothing on checks made before those tests. */
export function CarbonClaims({ check }: { check: CheckView }) {
  const rows = check.claims.filter((c) => c.carbon).sort((a, b) => failures(b) - failures(a) || a.page - b.page || a.key.localeCompare(b.key))
  if (rows.length === 0) return null
  const failing = rows.filter((c) => failures(c) > 0).length
  return (
    <section className="carbon-claims" aria-labelledby="carbon-claims-title">
      <h2 id="carbon-claims-title" className="section-title">Carbon footprint claims</h2>
      <p className="form-hint">
        {failing === 0
          ? `None of the ${rows.length} claims about emissions failed a carbon test.`
          : `${failing} of ${rows.length} claims about emissions failed at least one carbon test.`} Open a claim to see why. These tests do not change the verdict or the score.
      </p>
      <DataTable<ClaimResult>
        label="Claims about emissions and the carbon tests they failed"
        rows={rows}
        rowKey={(c) => c.key}
        expand={(c) => <Reasons claim={c} />}
        expandLabel={(c) => `Show the carbon tests for: ${c.claim}`}
        columns={[
          {
            key: 'claim', header: 'Claim', value: (c) => `${c.claim} ${c.quote}`, filter: 'text',
            cell: (c) => <PageLink reportId={check.reportId} page={c.page} claimKey={c.key} className="claim-text claim-open">{c.claim}</PageLink>,
          },
          { key: 'page', header: 'Page', value: (c) => c.page, align: 'right', width: '64px', cell: (c) => <PageLink reportId={check.reportId} page={c.page} claimKey={c.key} /> },
          {
            key: 'failed', header: 'Failed tests', value: (c) => failedNames(c).join(', ') || 'None', filter: 'text', width: '190px',
            cell: (c) => failedNames(c).length === 0 ? <span className="form-hint">None</span>
              : <span className="band-pills">{failedNames(c).map((n) => <span key={n} className="pill o-Failed">{n}</span>)}</span>,
          },
        ]}
      />
    </section>
  )
}

const Outcome = ({ outcome }: { outcome?: string }) =>
  outcome ? <span className={`pill o-${outcome}`}>{OUTCOME[outcome] ?? outcome}</span> : <span className="form-hint">—</span>

function Reasons({ claim }: { claim: ClaimResult }) {
  const tests = TESTS.map((t) => ({ ...t, r: result(claim, t.code) })).filter((t) => t.r)
    .sort((a, b) => RULE_ORDER.indexOf(a.r!.outcome) - RULE_ORDER.indexOf(b.r!.outcome))
  return (
    <div className="claim-detail-body">
      <blockquote className="quote">“{claim.quote}”</blockquote>
      <DataTable
        label="Why this claim passed or failed each carbon test"
        tools={false}
        rows={tests}
        rowKey={(t) => t.code}
        columns={[
          { key: 'test', header: 'Test', width: '110px', cell: (t) => t.header },
          { key: 'outcome', header: 'Outcome', width: '120px', cell: (t) => <Outcome outcome={t.r!.outcome} /> },
          { key: 'reason', header: 'Reason', cell: (t) => t.r!.reason },
        ]}
      />
    </div>
  )
}
