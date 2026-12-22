import { useState } from 'react'
import { useLoad } from '../api/companies'
import { formatRulingDate } from '../api/dates'
import { linkRuling, outcomeTone, searchRulings, type Ruling, type RulingHit } from '../api/evidence'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'
import { BoundaryWarning } from './BoundaryWarning'

const Outcome = ({ value }: { value: string | null }) =>
  value ? <span className={`pill tone-${outcomeTone(value)}`}>{value}</span> : <span className="form-hint">—</span>

/** ASA rulings and CMA cases about this company: the linked ones, and a search to find more. */
export function CompanyRulings({ companyId, editor }: { companyId: string; editor: boolean }) {
  const [load, reload] = useLoad<{ linked: Ruling[] }>(`/api/v1/companies/${encodeURIComponent(companyId)}/rulings`)
  const [hits, setHits] = useState<RulingHit[] | null>(null)
  const [words, setWords] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function search() {
    setBusy('search'); setError(null)
    const res = await searchRulings(companyId, words.trim() || undefined)
    setBusy(null)
    if (!res.ok) { setError(res.error); return }
    setHits(res.data)
  }

  async function link(url: string, linked: boolean) {
    setBusy(url); setError(null)
    const res = await linkRuling(companyId, url, linked)
    setBusy(null)
    if (!res.ok) { setError(res.error); return }
    setHits((h) => h?.filter((x) => x.url !== url) ?? null)
    reload()
  }

  const header = <h2 className="section-title">ASA rulings and CMA cases</h2>
  if (load.state === 'loading') return <>{header}<Loading label="Loading rulings…" kind="inline" /></>
  if (load.state === 'error') return <>{header}<p className="form-error" role="alert">{load.error}</p></>

  return (
    <section aria-label="ASA rulings and CMA cases">
      {header}
      <p className="form-hint">Rulings against the company on environmental claims are flagged on similar claims in its checks.</p>
      {load.data.linked.length === 0 ? <><h3 className="detail-title">Linked to this company</h3><p className="form-hint">None linked yet.</p></> : (
        <DataTable label="Rulings and cases linked to this company" rows={load.data.linked} rowKey={(r) => r.url} tools={false} columns={[
          { key: 'body', header: 'Body', cell: (r) => r.body, width: '70px' },
          { key: 'title', header: 'Ruling or case', cell: (r) => <><a className="link" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a>{r.summary && <span className="claim-meta">{r.summary.length > 180 ? `${r.summary.slice(0, 180)}…` : r.summary}</span>}<BoundaryWarning companyId={companyId} name={r.title} /></> },
          { key: 'outcome', header: 'Outcome', cell: (r) => <Outcome value={r.outcome} />, width: '170px' },
          { key: 'date', header: 'Date', cell: (r) => formatRulingDate(r.date), width: '130px' },
          { key: 'env', header: 'Green claims', cell: (r) => (r.environmental ? 'Yes' : 'No'), width: '110px' },
          ...(editor ? [{ key: 'act', header: '', width: '100px', cell: (r: Ruling) => <button type="button" className="btn small" disabled={busy !== null} onClick={() => void link(r.url, false)}>Unlink</button> }] : []),
        ]} />
      )}

      {editor && (
        <>
          <div className="inline-form card registry-search">
            <label className="field grow">Search the ASA and CMA (leave empty to use the company name)
              <input value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void search() }} placeholder="Company or brand name" />
            </label>
            <button type="button" className="btn" disabled={busy !== null} onClick={() => void search()}>{busy === 'search' ? 'Searching…' : 'Find rulings'}</button>
          </div>
          {hits && (
            <DataTable label="Rulings and cases found in the search" rows={hits} rowKey={(h) => h.url} tools={false} empty="No rulings or cases found for that name." columns={[
              { key: 'body', header: 'Body', cell: (h) => h.body, width: '70px' },
              { key: 'title', header: 'Ruling or case', cell: (h) => <><a className="link" href={h.url} target="_blank" rel="noopener noreferrer">{h.title}</a>{h.summary && <span className="claim-meta">{h.summary}</span>}<BoundaryWarning companyId={companyId} name={h.title} /></> },
              { key: 'outcome', header: 'Outcome', cell: (h) => <Outcome value={h.outcome} />, width: '150px' },
              { key: 'date', header: 'Date', cell: (h) => formatRulingDate(h.date), width: '130px' },
              { key: 'env', header: 'Green claims', cell: (h) => (h.environmental ? 'Likely' : '—'), width: '110px' },
              { key: 'act', header: '', width: '170px', cell: (h) => <button type="button" className="btn small" disabled={busy !== null} onClick={() => void link(h.url, true)}>{busy === h.url ? 'Linking…' : 'About this company'}</button> },
            ]} />
          )}
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  )
}
