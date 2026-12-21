import { rankFixFirst, type CheckView, type ClaimResult } from '../api/checks'
import { DataTable } from '../components/DataTable'
import { PageLink } from './PageLink'


type Row = { n: number; c: ClaimResult }

/** The ranked list a customer works through: numbered, with the score, band and the principle to fix first. */
export function FixFirst({ check }: { check: CheckView }) {
  const rows: Row[] = rankFixFirst(check.claims).map((c, i) => ({ n: i + 1, c }))
  if (!check.claims.some((c) => c.score)) return null
  return (
    <section className="fix-first" aria-labelledby="fix-first-title">
      <h2 id="fix-first-title" className="section-title">Fix this first</h2>
      <p className="form-hint">Claims ranked by how likely they are to mislead and how much that matters. Start at the top.</p>
      <DataTable<Row>
        label="Claims to fix first, highest risk at the top"
        tools={false}
        rows={rows}
        rowKey={(r) => r.c.key}
        empty="No claim scores Medium or High. Nothing needs fixing first."
        columns={[
          { key: 'n', header: '#', width: '56px', cell: (r) => <span className={`rank band-${r.c.score!.band}`}>{r.n}</span> },
          {
            key: 'claim', header: 'Claim', cell: (r) => (
              <>
                <PageLink reportId={check.reportId} page={r.c.page} claimKey={r.c.key} className="claim-text claim-open">{r.c.claim}</PageLink>
                <span className="form-hint fix-sub">{r.c.score!.fixFirst ? `Fix first: ${r.c.score!.fixFirst}` : 'Review the claim and its evidence'}</span>
              </>
            ),
          },
          { key: 'score', header: 'Score', align: 'right', width: '90px', cell: (r) => <ScoreValue c={r.c} /> },
          { key: 'band', header: 'Band', width: '170px', cell: (r) => <BandPills c={r.c} /> },
          { key: 'page', header: 'Page', align: 'right', width: '64px', cell: (r) => <PageLink reportId={check.reportId} page={r.c.page} claimKey={r.c.key} /> },
        ]}
      />
    </section>
  )
}

export const ScoreValue = ({ c }: { c: ClaimResult }) => (c.score ? <span className="score-value">{c.score.value}</span> : <span className="form-hint">—</span>)

export const BandPills = ({ c }: { c: ClaimResult }) =>
  c.score ? (
    <span className="band-pills">
      <span className={`pill band-${c.score.band}`}>{c.score.band}</span>
      {c.score.prohibitedInEu && <span className="pill band-High" title="EU rules prohibit this claim as worded">EU: prohibited</span>}
    </span>
  ) : <span className="form-hint">—</span>
