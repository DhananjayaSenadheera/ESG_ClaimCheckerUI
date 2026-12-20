import { useRef, useState } from 'react'
import { useLoad } from '../api/companies'
import { importSbti, type SbtiSnapshot } from '../api/evidence'
import { useSession } from '../auth/session'
import { DataTable } from '../components/DataTable'
import { FilePicker } from '../components/FilePicker'

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—')

/** Outside sources the checks use, how fresh each is, and (for admins) fetching a new copy. */
export function Evidence() {
  const { session } = useSession()
  const admin = session.state === 'signed-in' && session.me.roles.includes('Admin')
  const [load, reload] = useLoad<{ latest: SbtiSnapshot | null }>('/api/v1/evidence/sbti')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  async function run(file?: File) {
    setBusy(true); setError(null); setNotice(null)
    const res = await importSbti(file)
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    setNotice(`Stored ${res.data.rows.toLocaleString()} companies from the SBTi file.`)
    if (fileInput.current) fileInput.current.value = ''
    reload()
  }

  const latest = load.state === 'ready' ? load.data.latest : null
  return (
    <>
      <h1 className="title">Evidence</h1>
      <p className="lead">Outside sources each check compares claims against. Every download is kept whole with its date and fingerprint, so a check can always show exactly which data it used.</p>
      {load.state === 'loading' && <p className="lead" role="status">Loading…</p>}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {load.state === 'ready' && (
        <DataTable label="Evidence sources" tools={false} rows={[{ name: 'SBTi target dashboard', latest }]} rowKey={(r) => r.name} columns={[
          { key: 'name', header: 'Source', cell: (r) => <><strong>{r.name}</strong><span className="claim-meta">Company targets: validated, committed or removed</span></> },
          { key: 'fetched', header: 'Fetched', cell: (r) => when(r.latest?.retrievedAt ?? null), width: '190px' },
          { key: 'updated', header: 'SBTi data of', cell: (r) => when(r.latest?.sourceUpdatedAt ?? null), width: '190px' },
          { key: 'rows', header: 'Companies', align: 'right', cell: (r) => r.latest ? r.latest.rows.toLocaleString() : '—', width: '110px' },
          { key: 'file', header: 'File', cell: (r) => r.latest ? <span className="hash" title={`SHA-256 ${r.latest.fileHash}`}>{r.latest.fileHash.slice(0, 12)}</span> : 'Not fetched yet', width: '150px' },
        ]} />
      )}
      {admin && (
        <section className="card inline-form" aria-label="Update the SBTi data">
          <h2 className="card-title">Update the SBTi data</h2>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void run()}>{busy ? 'Working…' : 'Fetch the latest SBTi file'}</button>
          <FilePicker ref={fileInput} label="Or upload the SBTi “data by company” file (.xlsx)" accept=".xlsx" onPick={(f) => { if (f) void run(f) }} disabled={busy} button="Choose .xlsx" />
          {latest === null && <p className="form-hint full">No SBTi data yet. Fetch it once, then match each company on its page.</p>}
          {error && <p className="form-error full" role="alert">{error}</p>}
          {notice && <p className="form-notice full" role="status">{notice}</p>}
        </section>
      )}
    </>
  )
}
