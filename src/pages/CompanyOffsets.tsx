import { useState } from 'react'
import { Link } from 'react-router'
import { useLoad } from '../api/companies'
import { decideOffsetName, searchOffsets, type CompanyOffsets as View, type OffsetName } from '../api/evidence'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'

const period = (n: OffsetName) => (n.firstYear === null ? 'Not in the newest data' : n.firstYear === n.lastYear ? String(n.firstYear) : `${n.firstYear} to ${n.lastYear}`)

/** Carbon credits retired in the company's name in the offset registries, and the names that belong to it. */
export function CompanyOffsets({ companyId, editor }: { companyId: string; editor: boolean }) {
  const [load, reload] = useLoad<View>(`/api/v1/companies/${encodeURIComponent(companyId)}/offsets`)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<OffsetName[] | null>(null)

  async function decide(n: OffsetName, linked: boolean) {
    setError(null)
    const res = await decideOffsetName(companyId, n.nameKey, linked)
    if (!res.ok) { setError(res.error); return }
    reload()
  }

  async function search() {
    setError(null)
    const res = await searchOffsets(query)
    if (!res.ok) { setError(res.error); return }
    setFound(res.data)
  }

  const header = <h2 className="section-title">Carbon offset registries</h2>
  if (load.state === 'loading') return <>{header}<Loading label="Loading offset registries…" kind="inline" /></>
  if (load.state === 'error') return <>{header}<p className="form-error" role="alert">{load.error}</p></>
  const v = load.data
  if (!v.hasData) return <>{header}<div className="empty">No offset registry data yet. An admin can fetch it on the <Link className="link" to="/evidence">Evidence</Link> page.</div></>

  const names = (rows: OffsetName[], label: string, action: 'link' | 'unlink') => (
    <DataTable label={label} rows={rows} rowKey={(n) => n.nameKey} tools={false} empty="None." columns={[
      { key: 'name', header: 'Name in the registries', cell: (n) => n.name },
      { key: 'credits', header: 'Credits retired', align: 'right', cell: (n) => Math.floor(n.credits).toLocaleString(), width: '150px' },
      { key: 'years', header: 'Years', cell: (n) => period(n), width: '190px' },
      ...(editor ? [{
        key: 'act', header: '', width: '170px',
        cell: (n: OffsetName) => action === 'link'
          ? <button type="button" className="btn small" onClick={() => void decide(n, true)}>Link to this company</button>
          : <button type="button" className="btn small" onClick={() => void decide(n, false)}>Unlink</button>,
      }] : []),
    ]} />
  )

  return (
    <section aria-label="Carbon offset registries">
      {header}
      <p className="form-hint">Carbon credits retired in the company's name in Verra, Gold Standard and five other registries. One credit stands for one tonne of CO2e. Checks set them beside claims about offsets and carbon neutrality.
        Many retirements name nobody, so the real number can be higher, and finding none proves nothing.
        {' '}Source: <a className="link" href="https://carbonplan.org/research/offsets-db" target="_blank" rel="noreferrer">OffsetsDB by CarbonPlan</a>{v.asOf && <>, data of {new Date(v.asOf).toLocaleDateString()}</>}.</p>
      {v.linked.length === 0
        ? <><h3 className="detail-title">Linked names</h3><p className="form-hint">{v.suggestions.length === 0 ? 'None linked yet, and no name in the registries starts with this company’s name.' : 'None linked yet.'}</p></>
        : names(v.linked, 'Linked names', 'unlink')}
      {v.years.length > 0 && (
        <DataTable label="Credits retired by year" rows={v.years} rowKey={(y) => `${y.year}${y.registry}`} tools={false} columns={[
          { key: 'year', header: 'Year', align: 'right', cell: (y) => y.year, width: '90px' },
          { key: 'registry', header: 'Registry', cell: (y) => y.registry },
          { key: 'credits', header: 'Credits retired', align: 'right', cell: (y) => Math.floor(y.credits).toLocaleString() },
        ]} />
      )}
      {editor && (
        <>
          {v.suggestions.length > 0 && names(v.suggestions, 'Suggested names', 'link')}
          <div className="inline-form card registry-search">
            <label className="field grow">Search the offset registries by name
              <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && query.trim().length >= 2) void search() }} placeholder="Company or brand name" />
            </label>
            <button type="button" className="btn" onClick={() => void search()} disabled={query.trim().length < 2}>Search</button>
          </div>
          {found && names(found.filter((f) => !v.linked.some((l) => l.nameKey === f.nameKey)), 'Offset registry search results', 'link')}
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  )
}
