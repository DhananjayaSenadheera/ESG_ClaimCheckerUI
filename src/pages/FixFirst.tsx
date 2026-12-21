import { rankFixFirst, type CheckView, type ClaimResult } from '../api/checks'
import { DataTable } from '../components/DataTable'

const pdfPage = (reportId: string, page: number) => `/api/v1/reports/${encodeURIComponent(reportId)}/file#page=${page}`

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
        label="Fix this first"
        tools={false}
        rows={rows}
        rowKey={(r) => r.c.key}
        empty="No claim scores Medium or High. Nothing needs fixing first."
        columns={[
          { key: 'n', header: '#', width: '56px', cell: (r) => <span className={`rank band-${r.c.score!.band}`}>{r.n}</span> },
          {
            key: 'claim', header: 'Claim', cell: (r) => (
              <>
                <span className="claim-text">{r.c.claim}</span>
                <span className="form-hint fix-sub">{r.c.score!.fixFirst ? `Fix first: ${r.c.score!.fixFirst}` : 'Review the claim and its evidence'}</span>
              </>
            ),
          },
          { key: 'score', header: 'Score', align: 'right', width: '90px', cell: (r) => <ScoreValue c={r.c} /> },
          { key: 'band', header: 'Band', width: '170px', cell: (r) => <BandPills c={r.c} /> },
          { key: 'page', header: 'Page', align: 'right', width: '64px', cell: (r) => <a className="link" href={pdfPage(check.reportId, r.c.page)} target="_blank" rel="noopener">{r.c.page}</a> },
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
