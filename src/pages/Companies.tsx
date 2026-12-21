import { DataTable } from '../components/DataTable'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import { canEdit, COMPANIES_CHANGED, useLoad, type CompanySummary } from '../api/companies'
import { useSession } from '../auth/session'
import { Loading } from '../components/Loading'

export function Companies() {
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const [load, reload] = useLoad<CompanySummary[]>('/api/v1/companies')

  return (
    <>
      <h1 className="title">Companies</h1>
      <p className="lead">Each company holds the reports that get checked.</p>
      {editor && <AddCompany onAdded={() => { reload(); window.dispatchEvent(new Event(COMPANIES_CHANGED)) }} />}
      <h2 className="section-title">All companies</h2>
      {load.state === 'loading' && <Loading label="Loading companies…" kind="table" />}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {load.state === 'ready' && load.data.length === 0 && (
        <div className="empty">No companies yet.{editor ? ' Add the first one above.' : ' An analyst or admin can add them.'}</div>
      )}
      {load.state === 'ready' && load.data.length > 0 && (
        <DataTable label="Companies you are checking" rows={load.data} rowKey={(c) => c.id} initialSort={{ key: 'name', dir: 'asc' }} columns={[
          { key: 'name', header: 'Company', value: (c) => c.name, filter: 'text', cell: (c) => <Link className="link" to={`/companies/${c.id}`}>{c.name}</Link> },
          { key: 'sector', header: 'Sector', value: (c) => c.sector, filter: 'select', cell: (c) => c.sector ?? '—' },
          { key: 'country', header: 'Country', value: (c) => c.country, filter: 'select', cell: (c) => c.country ?? '—', width: '110px' },
          { key: 'reports', header: 'Reports', value: (c) => c.reports, align: 'right', cell: (c) => c.reports, width: '110px' },
        ]} />
      )}
    </>
  )
}

function AddCompany({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = useState('')
  const [sector, setSector] = useState('')
  const [country, setCountry] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await api('/api/v1/companies', { method: 'POST', body: { name, sector: sector || null, country: country || null } })
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    setName(''); setSector(''); setCountry('')
    onAdded()
  }

  return (
    <form className="card inline-form" onSubmit={submit} aria-label="Add a company">
      <h2 className="card-title">Add a company</h2>
      <label className="field grow">Company name<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={300} /></label>
      <label className="field">Sector<input value={sector} onChange={(e) => setSector(e.target.value)} maxLength={100} /></label>
      <label className="field narrow">Country<input value={country} onChange={(e) => setCountry(e.target.value.toUpperCase())} maxLength={2} placeholder="GB" /></label>
      <button type="submit" className="btn primary" disabled={busy || !name.trim()}>{busy ? 'Adding…' : 'Add company'}</button>
      {error && <p className="form-error full" role="alert">{error}</p>}
    </form>
  )
}
