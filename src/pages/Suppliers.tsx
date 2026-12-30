import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api/client'
import { canEdit, useLoad } from '../api/companies'
import { dateAndTime } from '../api/dates'
import { parentText, statusText, statusTone, type SupplierSummary, type SupplierView } from '../api/suppliers'
import { useSession } from '../auth/session'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'
import { SupplierRules } from './SupplierRules'

const parent = (s: SupplierSummary) => (s.companyNumber ? parentText(s.parentOutcome, s.parentName) : null)

export function Suppliers() {
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const [load, reload] = useLoad<SupplierSummary[]>('/api/v1/suppliers')

  return (
    <>
      <h1 className="title">Suppliers</h1>
      <p className="lead">The companies you buy from. Start by confirming which registered company each one is, then see what public records say about it. Suppliers do not get a score.</p>
      {editor && <AddSupplier onFailed={reload} />}
      <h2 className="section-title">All suppliers</h2>
      {load.state === 'loading' && <Loading label="Loading suppliers…" kind="table" />}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {load.state === 'ready' && load.data.length === 0 && (
        <div className="empty">No suppliers yet.{editor ? ' Add the first one above.' : ' An analyst or admin can add them.'}</div>
      )}
      {load.state === 'ready' && load.data.length > 0 && (
        <DataTable label="Your suppliers" rows={load.data} rowKey={(s) => s.id} initialSort={{ key: 'name', dir: 'asc' }} columns={[
          { key: 'name', header: 'Supplier', value: (s) => s.name, filter: 'text', cell: (s) => <Link className="link supplier-name" to={`/suppliers/${s.id}`}>{s.name}</Link> },
          { key: 'legal', header: 'Registered company', value: (s) => s.legalName ?? 'Not confirmed', filter: 'text', cell: (s) => s.legalName ?? <span className="pill">Not confirmed</span> },
          { key: 'number', header: 'Company number', value: (s) => s.companyNumber, filter: 'text', cell: (s) => s.companyNumber ?? '—', width: '150px' },
          { key: 'status', header: 'Status', value: (s) => (s.companyNumber ? statusText(s.status, s.statusDetail) : null), filter: 'select',
            cell: (s) => (s.companyNumber ? <span className={`pill ${statusTone(s.status, s.statusDetail)}`}>{statusText(s.status, s.statusDetail)}</span> : '—') },
          { key: 'parent', header: 'Parent', value: parent, filter: 'text', cell: (s) => (!s.companyNumber ? '—' : !s.parentCheckedAt ? <span className="pill tone-warn">{parent(s)}</span>
            : <>{parent(s)}<span className="cell-source">GLEIF, {dateAndTime(s.parentCheckedAt)}</span></>) },
          { key: 'checked', header: 'Companies House checked', value: (s) => s.checkedAt, cell: (s) => (s.checkedAt ? dateAndTime(s.checkedAt) : '—'), width: '190px' },
        ]} />
      )}
      <SupplierRules editor={editor} />
    </>
  )
}

function AddSupplier({ onFailed }: { onFailed: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const res = await api<SupplierView>('/api/v1/suppliers', { method: 'POST', body: { name } })
    setBusy(false)
    // The name can be in the list by now: from someone else, or from here when only the answer was lost.
    if (!res.ok) { setError(res.error); onFailed(); return }
    void navigate(`/suppliers/${res.data.id}`) // where the matches are waiting
  }

  return (
    <form className="card inline-form" onSubmit={submit} aria-label="Add a supplier">
      <h2 className="card-title">Add a supplier</h2>
      <label className="field grow">Supplier name<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={300} /></label>
      <button type="submit" className="btn primary" disabled={busy || !name.trim()}>{busy ? 'Adding…' : 'Add supplier'}</button>
      <p className="form-hint full">Next, the name is looked up in Companies House, the UK company register, and you pick the right company.</p>
      {error && <p className="form-error full" role="alert">{error}</p>}
    </form>
  )
}
