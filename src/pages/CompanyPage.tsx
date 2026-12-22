import { DataTable } from '../components/DataTable'
import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { stateLabel, startCheck, type CheckView } from '../api/checks'
import { CompanySbti } from './CompanySbti'
import { CompanyOffsets } from './CompanyOffsets'
import { CompanyRegistries } from './CompanyRegistries'
import { CompanyRulings } from './CompanyRulings'
import { FilePicker } from '../components/FilePicker'
import { api } from '../api/client'
import { canEdit, useLoad, type CompanyDetail } from '../api/companies'
import { useSession } from '../auth/session'
import { usePageTitle } from '../components/pageTitle'
import { Loading } from '../components/Loading'
import { features } from '../features'

const MAX_MB = 50

const formatDate = (iso: string) => new Date(iso).toLocaleDateString()

export function CompanyPage() {
  const { id = '' } = useParams()
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const [load, reload] = useLoad<CompanyDetail>(`/api/v1/companies/${encodeURIComponent(id)}`)

  usePageTitle(load.state === 'ready' ? load.data.name : 'Company')
  if (load.state === 'loading') return <Loading label="Loading the company…" lines={5} />
  if (load.state === 'error') return <><h1 className="title">Company</h1><p className="form-error" role="alert">{load.error}</p></>

  const c = load.data
  return (
    <>
      <p className="crumbs"><Link className="link" to="/companies">Companies</Link> / {c.name}</p>
      <h1 className="title">{c.name}</h1>
      <p className="lead">{[c.sector, c.country, c.registryNumber && `Registry ${c.registryNumber}`].filter(Boolean).join(' · ') || 'No details yet.'}</p>
      {editor && <UploadReport companyId={c.id} onUploaded={reload} />}
      <h2 className="section-title">Reports</h2>
      {c.reports.length === 0 ? (
        <div className="empty">No reports yet.{editor ? ' Upload the first one above.' : ''}</div>
      ) : (
        <DataTable label="Reports uploaded for this company" rows={c.reports} rowKey={(r) => r.id} initialSort={{ key: 'uploaded', dir: 'desc' }} columns={[
          { key: 'title', header: 'Report', value: (r) => r.title, filter: 'text', cell: (r) => r.title },
          { key: 'year', header: 'Year', value: (r) => r.year, filter: 'select', align: 'right', cell: (r) => r.year, width: '90px' },
          { key: 'pages', header: 'Pages', value: (r) => r.pages, align: 'right', cell: (r) => r.pages, width: '80px' },
          { key: 'uploaded', header: 'Uploaded', value: (r) => r.uploadedAt, cell: (r) => formatDate(r.uploadedAt), width: '120px' },
          { key: 'file', header: 'File', cell: (r) => <><a className="link" href={`/api/v1/reports/${r.id}/file`} target="_blank" rel="noopener">Open PDF</a></> },
          { key: 'check', header: 'Check', cell: (r) => <ReportCheck reportId={r.id} editor={editor} /> },
        ]} />
      )}
      {features.esgScore && (
        <section aria-label="ESG score">
          <h2 className="section-title">ESG score</h2>
          <div className="card esg-link">
            <p>For your own company: enter its ESG data and get a self-assessment, with what to work on first.</p>
            <Link className="btn" to={`/companies/${c.id}/esg`}>Open ESG score</Link>
          </div>
        </section>
      )}
      <CompanySbti companyId={c.id} editor={editor} />
      <CompanyRegistries companyId={c.id} editor={editor} />
      <CompanyOffsets companyId={c.id} editor={editor} />
      <CompanyRulings companyId={c.id} editor={editor} />
    </>
  )
}

/** The report's latest check, and a button to start a new one. */
function ReportCheck({ reportId, editor }: { reportId: string; editor: boolean }) {
  const [checks] = useLoad<CheckView[]>(`/api/v1/reports/${encodeURIComponent(reportId)}/checks`)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  async function start() {
    setBusy(true); setError(null)
    const res = await startCheck(reportId)
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    void navigate(`/checks/${res.data.id}`)
  }

  const latest = checks.state === 'ready' ? checks.data[0] : undefined
  return (
    <span className="cell-actions">
      {checks.state === 'loading' && <span className="form-hint">…</span>}
      {checks.state === 'error' && <span className="form-error">{checks.error}</span>}
      {latest && <Link className="link" to={`/checks/${latest.id}`}>{stateLabel(latest.state)}</Link>}
      {checks.state === 'ready' && !latest && <span className="form-hint">Not checked</span>}
      {editor && <button type="button" className="btn small" onClick={start} disabled={busy}>{busy ? 'Starting…' : latest ? 'Check again' : 'Start check'}</button>}
      {error && <span className="form-error" role="alert">{error}</span>}
    </span>
  )
}

function UploadReport({ companyId, onUploaded }: { companyId: string; onUploaded: () => void }) {
  const [title, setTitle] = useState('')
  const [year, setYear] = useState(() => String(new Date().getFullYear() - 1))
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  function pick(f: File | null) {
    setDone(null)
    setError(f && f.size > MAX_MB * 1024 * 1024 ? `That file is larger than ${MAX_MB} MB.` : null)
    setFile(f)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!file) return
    setBusy(true); setError(null); setDone(null)
    const form = new FormData()
    form.append('title', title.trim())
    form.append('year', year)
    form.append('file', file)
    const res = await api(`/api/v1/companies/${encodeURIComponent(companyId)}/reports`, { method: 'POST', form })
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    setDone(`Uploaded "${title.trim()}".`)
    setTitle(''); setFile(null)
    if (fileInput.current) fileInput.current.value = ''
    onUploaded()
  }

  const tooBig = !!file && file.size > MAX_MB * 1024 * 1024
  return (
    <form className="card inline-form" onSubmit={submit} aria-label="Upload a report">
      <h2 className="card-title">Upload a report</h2>
      <label className="field grow">Report title<input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={300} placeholder="Annual report 2025" /></label>
      <label className="field narrow">Year<input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} required /></label>
      <FilePicker ref={fileInput} label={`PDF (up to ${MAX_MB} MB, 400 pages)`} accept="application/pdf,.pdf" onPick={pick} required button="Choose PDF" />
      <button type="submit" className="btn primary" disabled={busy || !file || tooBig || !title.trim() || year.length !== 4}>
        {busy ? 'Uploading…' : 'Upload report'}
      </button>
      {error && <p className="form-error full" role="alert">{error}</p>}
      {done && <p className="form-notice full" role="status">{done}</p>}
    </form>
  )
}
