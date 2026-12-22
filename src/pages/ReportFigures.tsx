import type { CheckView, ReportFigure } from '../api/checks'
import { formatRulingDate } from '../api/dates'
import { DataTable } from '../components/DataTable'
import { PageLink } from './PageLink'

const whole = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 0 })

const RESULT: Record<ReportFigure['outcome'], { label: string; tone: string; why: string }> = {
  Same: { label: 'Same', tone: 'tone-ok', why: 'The registries show the number the report gives.' },
  SourceHigher: { label: 'Look into it', tone: 'tone-warn', why: 'The registries show more. Their total can include customers’ credits, or credits the report counts in another year.' },
  SourceLower: { label: 'Look into it', tone: 'tone-warn', why: 'The registries show less. Many retirements name nobody, and some are recorded after the year ends.' },
}

/** Carbon credit figures the report gives outside its claims, beside the registries. Nothing when there are none to compare. */
export function ReportFigures({ check }: { check: CheckView }) {
  const rows = check.figures ?? []
  if (rows.length === 0) return null
  return (
    <section className="report-figures" aria-labelledby="report-figures-title">
      <h2 id="report-figures-title" className="section-title">Carbon credit figures to compare</h2>
      <p className="form-hint">
        The report gives {rows.length === 1 ? 'this figure' : 'these figures'} outside its claims. A difference is something to look into, not proof that the report is wrong. Verdicts and scores do not change.
      </p>
      <DataTable<ReportFigure>
        label="Carbon credits retired: the report and the offset registries"
        rows={rows}
        rowKey={(f) => `${f.page}-${f.year}-${f.stated}`}
        columns={[
          {
            key: 'quote', header: 'In the report', value: (f) => f.quote,
            cell: (f) => <PageLink reportId={check.reportId} page={f.page} className="claim-text claim-open">“{f.quote}”</PageLink>,
          },
          { key: 'page', header: 'Page', value: (f) => f.page, align: 'right', width: '64px', cell: (f) => <PageLink reportId={check.reportId} page={f.page} /> },
          { key: 'year', header: 'Year', value: (f) => f.year, align: 'right', width: '64px', cell: (f) => f.year },
          { key: 'stated', header: 'Report', value: (f) => f.stated, align: 'right', width: '96px', cell: (f) => whole(f.stated) },
          { key: 'found', header: 'Registries', value: (f) => f.found, align: 'right', width: '110px', cell: (f) => whole(f.found) },
          {
            key: 'result', header: 'Result', value: (f) => RESULT[f.outcome].label, width: '210px',
            cell: (f) => <><span className={`pill ${RESULT[f.outcome].tone}`}>{RESULT[f.outcome].label}</span><span className="claim-explain">{RESULT[f.outcome].why} Data of {formatRulingDate(f.asOf)}.</span></>,
          },
        ]}
      />
    </section>
  )
}
