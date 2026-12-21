import { Link } from 'react-router'
import { stateLabel, VERDICTS } from '../api/checks'
import { canEdit, useLoad } from '../api/companies'
import { useSession } from '../auth/session'
import { DataTable } from '../components/DataTable'

type CompanyRow = {
  companyId: string; company: string; sector: string | null; checkId: string | null; report: string | null; year: number | null
  state: string | null; completedAt: string | null; claims: number; verdicts: Record<string, number>; needsAttention: number
  high: number; medium: number; low: number; topScore: number | null
}
type Dashboard = {
  totals: { companies: number; reports: number; checks: number; claims: number; awaitingSignOff: number; signedOff: number }
  verdicts: Record<string, number>; bands: Record<string, number>; prohibitedInEu: number
  companies: CompanyRow[]
  recent: { checkId: string; companyId: string; company: string; report: string; state: string; startedAt: string }[]
}

const STEPS = [
  { title: 'Upload a company report', text: 'An annual or sustainability report PDF, up to 50 MB and 400 pages.', action: 'Upload report', to: '/companies' },
  { title: 'Start a claim check', to: '/checks', text: 'Claims are pulled out with their pages and checked against the evidence and the rule sets.', action: 'Start check' },
  { title: 'Review and sign off', to: '/sign-off', text: 'Read each verdict and its evidence. Nothing leaves the app until a reviewer signs off.', action: 'Open sign-off' },
]
const BANDS = ['High', 'Medium', 'Low'] as const
const n = (v: number) => v.toLocaleString()
const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100))

/** The home page: where every company stands, from each one's latest finished check. */
export function Home() {
  const [load] = useLoad<Dashboard>('/api/v1/dashboard')
  return (
    <>
      <h1 className="title">Dashboard</h1>
      <p className="lead">Where every company stands, from its latest finished check.</p>
      {load.state === 'loading' && <DashboardSkeleton />}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {load.state === 'ready' && (load.data.totals.checks === 0 ? <GetStarted /> : <Board d={load.data} />)}
    </>
  )
}

function Board({ d }: { d: Dashboard }) {
  const verdictTotal = Object.values(d.verdicts).reduce((a, b) => a + b, 0)
  const bandTotal = BANDS.reduce((a, b) => a + (d.bands[b] ?? 0), 0)
  const attention = (d.verdicts.Contradicted ?? 0) + (d.verdicts.NotSupported ?? 0)
  return (
    <>
      <ul className="kpis" aria-label="Totals">
        <Kpi label="Companies" value={d.totals.companies} to="/companies" />
        <Kpi label="Reports" value={d.totals.reports} />
        <Kpi label="Checks run" value={d.totals.checks} to="/checks" />
        <Kpi label="Claims in latest checks" value={d.totals.claims} />
        <Kpi label="Waiting for sign-off" value={d.totals.awaitingSignOff} to="/sign-off" tone={d.totals.awaitingSignOff > 0 ? 'warn' : undefined} />
        <Kpi label="Need attention" value={attention} tone={attention > 0 ? 'bad' : undefined} hint="Contradicted or not supported" />
      </ul>

      <div className="dash-grid">
        <section className="card chart-card" aria-labelledby="verdicts-chart">
          <div className="card-head"><span id="verdicts-chart">Verdicts across all companies</span><span className="form-hint">{n(verdictTotal)} claims</span></div>
          <div className="chart-body">
            <div className="stack" role="img" aria-label={VERDICTS.map((v) => `${v.label} ${d.verdicts[v.verdict] ?? 0}`).join(', ')}>
              {VERDICTS.map((v) => {
                const c = d.verdicts[v.verdict] ?? 0
                return c > 0 ? <span key={v.verdict} className={`stack-seg v-${v.verdict}`} style={{ flexGrow: c }} title={`${v.label}: ${n(c)}`} /> : null
              })}
            </div>
            <ul className="legend">
              {VERDICTS.map((v) => {
                const c = d.verdicts[v.verdict] ?? 0
                return (
                  <li key={v.verdict}><span className={`swatch v-${v.verdict}`} aria-hidden="true" />{v.label}
                    <span className="legend-n">{n(c)}</span><span className="legend-pct">{pct(c, verdictTotal)}%</span></li>
                )
              })}
            </ul>
          </div>
        </section>

        <section className="card chart-card" aria-labelledby="bands-chart">
          <div className="card-head"><span id="bands-chart">Risk of misleading, by band</span><span className="form-hint">{n(bandTotal)} scored claims</span></div>
          <div className="chart-body">
            <ul className="bars">
              {BANDS.map((b) => {
                const c = d.bands[b] ?? 0
                return (
                  <li key={b}>
                    <span className="bar-label">{b}</span>
                    <span className="bar-track"><span className={`bar-fill band-${b}`} style={{ width: `${pct(c, bandTotal)}%` }} /></span>
                    <span className="legend-n">{n(c)}</span>
                  </li>
                )
              })}
            </ul>
            <p className="form-hint">{n(d.prohibitedInEu)} claims are prohibited under EU rules as worded.</p>
          </div>
        </section>
      </div>

      <DataTable<CompanyRow>
        label="Where each company stands"
        rows={d.companies}
        rowKey={(r) => r.companyId}
        initialSort={{ key: 'attention', dir: 'desc' }}
        empty="No companies yet."
        columns={[
          { key: 'company', header: 'Company', value: (r) => r.company, filter: 'text', cell: (r) => <><Link className="link" to={`/companies/${r.companyId}`}>{r.company}</Link>{r.sector && <span className="claim-meta">{r.sector}</span>}</> },
          { key: 'report', header: 'Latest check', value: (r) => r.report ?? '', cell: (r) => (r.checkId ? <><Link className="link" to={`/checks/${r.checkId}`}>{r.report}</Link><span className="claim-meta">{r.year}</span></> : <span className="form-hint">No finished check</span>) },
          { key: 'state', header: 'Status', value: (r) => (r.state ? stateLabel(r.state) : 'None'), filter: 'select', width: '150px', cell: (r) => (r.state ? <span className={`pill check-state s-${r.state}`}>{stateLabel(r.state)}</span> : '—') },
          { key: 'claims', header: 'Claims', value: (r) => r.claims, align: 'right', width: '90px', cell: (r) => n(r.claims) },
          { key: 'attention', header: 'Need attention', value: (r) => r.needsAttention, align: 'right', width: '130px', cell: (r) => (r.needsAttention > 0 ? <span className="pill band-High">{n(r.needsAttention)}</span> : <span className="form-hint">0</span>) },
          { key: 'bands', header: 'Risk bands', width: '200px', cell: (r) => <MiniBands r={r} /> },
          { key: 'top', header: 'Top score', value: (r) => r.topScore ?? -1, align: 'right', width: '100px', cell: (r) => (r.topScore ?? '—') },
        ]}
      />

      <section className="card" aria-labelledby="recent-head">
        <div className="card-head"><span id="recent-head">Recent checks</span></div>
        <ul className="recent">
          {d.recent.map((c) => (
            <li key={c.checkId}>
              <Link className="link" to={`/checks/${c.checkId}`}>{c.company}</Link>
              <span className="form-hint">{c.report}</span>
              <span className="spacer" />
              <span className={`pill check-state s-${c.state}`}>{stateLabel(c.state)}</span>
              <span className="form-hint recent-when">{new Date(c.startedAt).toLocaleString()}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function Kpi({ label, value, to, tone, hint }: { label: string; value: number; to?: string; tone?: 'warn' | 'bad'; hint?: string }) {
  const body = (
    <>
      <span className="kpi-n">{n(value)}</span>
      <span className="kpi-label">{label}</span>
      {hint && <span className="kpi-hint">{hint}</span>}
    </>
  )
  return <li className={`kpi${tone ? ` ${tone}` : ''}`}>{to ? <Link to={to} className="kpi-body kpi-link">{body}</Link> : <div className="kpi-body">{body}</div>}</li>
}

function MiniBands({ r }: { r: CompanyRow }) {
  const total = r.high + r.medium + r.low
  if (total === 0) return <span className="form-hint">No scores</span>
  return (
    <span className="mini-bands" role="img" aria-label={`High ${r.high}, Medium ${r.medium}, Low ${r.low}`} title={`High ${r.high} · Medium ${r.medium} · Low ${r.low}`}>
      {r.high > 0 && <span className="band-High" style={{ flexGrow: r.high }} />}
      {r.medium > 0 && <span className="band-Medium" style={{ flexGrow: r.medium }} />}
      {r.low > 0 && <span className="band-Low" style={{ flexGrow: r.low }} />}
    </span>
  )
}

function DashboardSkeleton() {
  return (
    <div className="skeleton-wrap" role="status" aria-label="Loading the dashboard">
      <div className="kpis">{Array.from({ length: 6 }, (_, i) => <div key={i} className="kpi skeleton" />)}</div>
      <div className="dash-grid"><div className="card skeleton tall" /><div className="card skeleton tall" /></div>
    </div>
  )
}

function GetStarted() {
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  return (
    <section className="card" aria-labelledby="setup-head">
      <div className="card-head"><span id="setup-head">Get started</span><span className="form-hint">No checks yet</span></div>
      <ol className="steps">
        {STEPS.map((s, i) => (
          <li className="step" key={s.title}>
            <span className="step-n">{i + 1}</span>
            <div><h3>{s.title}</h3><p>{s.text}</p></div>
            <span className="spacer" />
            {editor || i === 2 ? <Link className={i === 0 ? 'btn primary' : 'btn'} to={s.to}>{s.action}</Link>
              : <button type="button" className="btn" disabled title="Analysts and admins upload reports">{s.action}</button>}
          </li>
        ))}
      </ol>
    </section>
  )
}
