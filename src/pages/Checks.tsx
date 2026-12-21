import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { startCheck } from '../api/checks'
import { canEdit, useLoad, type CompanyDetail, type CompanySummary } from '../api/companies'
import { useSession } from '../auth/session'
import { Select } from '../components/Select'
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
      {!editor && <div className="empty">Only analysts and admins can start checks. Open a check from its company's page to see it.</div>}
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
    </>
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
