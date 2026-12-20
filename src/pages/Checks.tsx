import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { startCheck } from '../api/checks'
import { canEdit, useLoad, type CompanyDetail, type CompanySummary } from '../api/companies'
import { useSession } from '../auth/session'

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
      {editor && companies.state === 'loading' && <p className="lead" role="status">Loading…</p>}
      {editor && companies.state === 'error' && <p className="form-error" role="alert">{companies.error}</p>}
      {editor && companies.state === 'ready' && (companies.data.length === 0
        ? <div className="empty">No companies yet. <Link className="link" to="/companies">Add a company</Link> and upload its report first.</div>
        : (
          <section className="card inline-form" aria-label="Start a check">
            <label className="field grow">Company
              <select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                <option value="">Choose a company</option>
                {companies.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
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

  if (company.state === 'loading') return <p className="form-hint full" role="status">Loading reports…</p>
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
      <label className="field grow">Report
        <select value={reportId} onChange={(e) => setReportId(e.target.value)}>
          <option value="">Choose a report</option>
          {company.data.reports.map((r) => <option key={r.id} value={r.id}>{r.title} ({r.year}, {r.pages} pages)</option>)}
        </select>
      </label>
      <button type="button" className="btn primary" disabled={!reportId || busy} onClick={start}>{busy ? 'Starting…' : 'Start check'}</button>
      <p className="form-hint full">Claude reads the whole report, so a check costs a little to run. You can start up to 20 a day.</p>
      {error && <p className="form-error full" role="alert">{error}</p>}
    </>
  )
}
