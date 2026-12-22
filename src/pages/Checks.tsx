import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { startCheck, stateLabel, type CheckListItem } from '../api/checks'
import { canEdit, useLoad, type CompanyDetail, type CompanySummary } from '../api/companies'
import { useSession } from '../auth/session'
import { Select } from '../components/Select'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'

/** Start a check: pick a company, then one of its reports. Uploading stays on the company page. */
export function Checks() {
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const [companies] = useLoad<CompanySummary[]>('/api/v1/companies')
  const [companyId, setCompanyId] = useState('')

  return (
    <>
      <h1 className="title">Checks</h1>
      <p className="lead">A check reads a company report, finds its environmental claims and tests each one against its evidence and the rules.</p>
      {!editor && <div className="empty">Only analysts and admins can start checks. You can open any check from the list below.</div>}
      {editor && companies.state === 'loading' && <Loading label="Loading companies…" kind="inline" />}
      {editor && companies.state === 'error' && <p className="form-error" role="alert">{companies.error}</p>}
      {editor && companies.state === 'ready' && (companies.data.length === 0
        ? <div className="empty">No companies yet. <Link className="link" to="/companies">Add a company</Link> and upload its report first.</div>
        : (
          <section className="card inline-form" aria-label="Start a check">
            <div className="field grow"><span id="pick-company">Company</span>
              <Select labelledBy="pick-company" value={companyId} onChange={setCompanyId} placeholder="Choose a company"
                options={companies.data.map((c) => ({ value: c.id, label: c.name }))} />
            </div>
            {companyId && <ReportPicker key={companyId} companyId={companyId} />}
          </section>
        ))}
      <PastChecks />
    </>
  )
}

/** Every check so far, newest first: running, failed and finished. */
function PastChecks() {
  const [checks] = useLoad<CheckListItem[]>('/api/v1/checks')
  if (checks.state === 'loading') return <Loading label="Loading checks…" kind="table" />
  if (checks.state === 'error') return <p className="form-error" role="alert">{checks.error}</p>
  return (
    <DataTable<CheckListItem>
      label="All checks"
      rows={checks.data}
      rowKey={(c) => c.checkId}
      initialSort={{ key: 'started', dir: 'desc' }}
      empty="No checks yet. Start the first one above."
      columns={[
        { key: 'company', header: 'Company', value: (c) => c.company, filter: 'select', width: '180px', cell: (c) => <Link className="link" to={`/companies/${c.companyId}`}>{c.company}</Link> },
        { key: 'report', header: 'Report', value: (c) => `${c.report} (${c.year})`, filter: 'text', cell: (c) => <Link className="link" to={`/checks/${c.checkId}`}>{c.report} ({c.year})</Link> },
        { key: 'state', header: 'Status', value: (c) => c.state, filter: 'select', optionLabel: stateLabel, width: '210px', cell: (c) => <span className={`pill check-state s-${c.state}`}>{stateLabel(c.state)}</span> },
        { key: 'claims', header: 'Claims', value: (c) => c.claims, align: 'right', width: '90px', cell: (c) => c.claims },
        { key: 'started', header: 'Started', value: (c) => Date.parse(c.startedAt), width: '190px', cell: (c) => new Date(c.startedAt).toLocaleString() },
      ]}
    />
  )
}

function ReportPicker({ companyId }: { companyId: string }) {
  const [company] = useLoad<CompanyDetail>(`/api/v1/companies/${encodeURIComponent(companyId)}`)
  const [reportId, setReportId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  if (company.state === 'loading') return <Loading label="Loading reports…" kind="inline" />
  if (company.state === 'error') return <p className="form-error full" role="alert">{company.error}</p>
  if (company.data.reports.length === 0) {
    return <p className="form-hint full">No reports for this company yet. <Link className="link" to={`/companies/${companyId}`}>Upload one on its page</Link>.</p>
  }

  async function start() {
    setBusy(true); setError(null)
    const res = await startCheck(reportId)
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    void navigate(`/checks/${res.data.id}`)
  }

  return (
    <>
      <div className="field grow"><span id="pick-report">Report</span>
        <Select labelledBy="pick-report" value={reportId} onChange={setReportId} placeholder="Choose a report"
          options={company.data.reports.map((r) => ({ value: r.id, label: `${r.title} (${r.year}, ${r.pages} pages)` }))} />
      </div>
      <button type="button" className="btn primary" disabled={!reportId || busy} onClick={start}>{busy ? 'Starting…' : 'Start check'}</button>
      <p className="form-hint full">Claude reads the whole report, so a check costs a little to run. You can start up to 20 a day.</p>
      {error && <p className="form-error full" role="alert">{error}</p>}
    </>
  )
}
