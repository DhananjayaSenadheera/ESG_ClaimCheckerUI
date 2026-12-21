import { useState } from 'react'
import { Link } from 'react-router'
import { useLoad } from '../api/companies'
import { decideSbti, searchSbti, statusTone, type CompanySbti as View, type SbtiRecord } from '../api/evidence'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'

const Status = ({ value }: { value: string | null }) =>
  value ? <span className={`pill tone-${statusTone(value)}`}>{value}</span> : <span className="form-hint">—</span>

/** Which SBTi company this is: shown when matched; picked from suggestions or a search when not. */
export function CompanySbti({ companyId, editor }: { companyId: string; editor: boolean }) {
  const [load, reload] = useLoad<View>(`/api/v1/companies/${encodeURIComponent(companyId)}/sbti`)
  const [changing, setChanging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<SbtiRecord[] | null>(null)

  async function decide(key: string | null) {
    setError(null)
    const res = await decideSbti(companyId, key)
    if (!res.ok) { setError(res.error); return }
    setChanging(false); setFound(null); setQuery('')
    reload()
  }

  async function search() {
    const res = await searchSbti(query)
    setFound(res.ok ? res.data : [])
    if (!res.ok) setError(res.error)
  }

  if (load.state === 'loading') return <Loading label="Loading SBTi…" kind="inline" />
  if (load.state === 'error') return <p className="form-error" role="alert">{load.error}</p>
  const v = load.data

  const header = <h2 className="section-title">Science Based Targets initiative (SBTi)</h2>
  if (!v.snapshot) {
    return <>{header}<div className="empty">No SBTi data yet. An admin can fetch it on the <Link className="link" to="/evidence">Evidence</Link> page.</div></>
  }

  const picker = (rows: SbtiRecord[], label: string) => (
    <DataTable label={label} rows={rows} rowKey={(r) => r.key} tools={false} empty="No SBTi companies with a similar name." columns={[
      { key: 'name', header: 'SBTi company', cell: (r) => r.name },
      { key: 'location', header: 'Location', cell: (r) => r.location ?? '—', width: '150px' },
      { key: 'sector', header: 'Sector', cell: (r) => r.sector ?? '—', width: '200px' },
      { key: 'near', header: 'Near-term', cell: (r) => <Status value={r.nearTermStatus} />, width: '150px' },
      { key: 'net', header: 'Net-zero', cell: (r) => <Status value={r.netZeroStatus} />, width: '150px' },
      ...(editor ? [{ key: 'pick', header: '', width: '150px', cell: (r: SbtiRecord) => <button type="button" className="btn small" onClick={() => void decide(r.key)}>This is the company</button> }] : []),
    ]} />
  )

  const choosing = v.decision === 'Undecided' || changing
  return (
    <section aria-label="SBTi">
      {header}
      {!choosing && v.decision === 'Matched' && v.record && (
        <div className="card sbti-card">
          <div><span className="claim-meta">Matched to</span><strong>{v.record.name}</strong></div>
          <div><span className="claim-meta">Near-term targets</span><Status value={v.record.nearTermStatus} /></div>
          <div><span className="claim-meta">Net-zero target</span><Status value={v.record.netZeroStatus} /></div>
          <div><span className="claim-meta">SBTi data of</span>{new Date(v.snapshot.sourceUpdatedAt ?? v.snapshot.retrievedAt).toLocaleDateString()}</div>
          {editor && <button type="button" className="btn small" onClick={() => setChanging(true)}>Change</button>}
        </div>
      )}
      {!choosing && v.decision === 'NotListed' && (
        <div className="card sbti-card"><span>Marked as not in the SBTi list. Checks use no SBTi evidence for it.</span>{editor && <button type="button" className="btn small" onClick={() => setChanging(true)}>Change</button>}</div>
      )}
      {!choosing && v.decision === 'NotInLatest' && (
        <div className="card sbti-card notice-warn"><span>The matched SBTi company is not in the newest SBTi data. Pick it again or mark it as not listed.</span>{editor && <button type="button" className="btn small" onClick={() => setChanging(true)}>Choose again</button>}</div>
      )}
      {choosing && (
        <>
          <p className="form-hint">Checks use this company's SBTi target status as outside evidence once you say which SBTi company it is.</p>
          {v.suggestions.length > 0 && picker(v.suggestions, 'SBTi suggestions')}
          {editor && (
            <div className="inline-form card">
              <label className="field grow">Search the SBTi list
                <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void search() }} placeholder="Company name" />
              </label>
              <button type="button" className="btn" onClick={() => void search()} disabled={!query.trim()}>Search</button>
              <button type="button" className="btn" onClick={() => void decide(null)}>Not in the SBTi list</button>
              {changing && <button type="button" className="btn" onClick={() => setChanging(false)}>Cancel</button>}
            </div>
          )}
          {found && picker(found, 'SBTi search results')}
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  )
}
