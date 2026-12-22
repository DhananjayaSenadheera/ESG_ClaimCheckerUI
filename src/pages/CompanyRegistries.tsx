import { useState } from 'react'
import { Link } from 'react-router'
import { useLoad } from '../api/companies'
import { decideRegistry, schemeLabel, searchRegistries, type CompanyRegistries as View, type RegistryHolder } from '../api/evidence'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'
import { Ownership } from './Ownership'

/** The company's accounts in the EU and UK emissions trading registries, and their verified emissions by year. */
export function CompanyRegistries({ companyId, editor }: { companyId: string; editor: boolean }) {
  const [load, reload] = useLoad<View>(`/api/v1/companies/${encodeURIComponent(companyId)}/registries`)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<RegistryHolder[] | null>(null)

  async function decide(h: RegistryHolder, linked: boolean) {
    setError(null)
    const res = await decideRegistry(companyId, h.scheme, h.holderKey, linked)
    if (!res.ok) { setError(res.error); return }
    setFound(null)
    reload()
  }

  async function search() {
    setError(null)
    const res = await searchRegistries(query)
    if (!res.ok) { setError(res.error); return }
    setFound(res.data)
  }

  const header = <h2 className="section-title">Emissions trading registries (EU and UK)</h2>
  if (load.state === 'loading') return <>{header}<Loading label="Loading registries…" kind="inline" /></>
  if (load.state === 'error') return <>{header}<p className="form-error" role="alert">{load.error}</p></>
  const v = load.data
  if (!v.hasData) return <>{header}<div className="empty">No registry data yet. An admin can fetch it on the <Link className="link" to="/evidence">Evidence</Link> page.</div></>

  const holders = (rows: RegistryHolder[], label: string, action: 'link' | 'unlink') => (
    <DataTable label={label} rows={rows} rowKey={(h) => `${h.scheme}|${h.holderKey}`} tools={false} empty="None." columns={[
      { key: 'scheme', header: 'Registry', cell: (h) => schemeLabel(h.scheme), width: '100px' },
      { key: 'holder', header: 'Account holder', cell: (h) => <>{h.holder}{h.byRegistrationNumber && <span className="pill tone-ok badge">Same company number</span>}</> },
      { key: 'sites', header: 'Sites', align: 'right', cell: (h) => h.sites, width: '80px' },
      { key: 'country', header: 'Country', cell: (h) => h.country ?? '—', width: '90px' },
      { key: 'owner', header: 'Owner, from GLEIF', width: '34%', cell: (h) => <Ownership companyId={companyId} holder={h.holder} country={h.country} /> },
      ...(editor ? [{
        key: 'act', header: '', width: '170px',
        cell: (h: RegistryHolder) => action === 'link'
          ? <button type="button" className="btn small" onClick={() => void decide(h, true)}>Link to this company</button>
          : <button type="button" className="btn small" onClick={() => void decide(h, false)}>Unlink</button>,
      }] : []),
    ]} />
  )

  return (
    <section aria-label="Emissions trading registries">
      {header}
      <p className="form-hint">Verified emissions of the company's regulated sites. Checks compare them with the Scope 1 figures in its reports.
        Each account holder's owner is looked up in GLEIF, the global company register, so you can see whether it belongs to this company before linking it.</p>
      <h3 className="detail-title">Linked account holders</h3>
      {v.linked.length === 0 ? <p className="form-hint">None linked yet.</p> : holders(v.linked, 'Linked account holders', 'unlink')}

      {v.years.length > 0 && (
        <>
          <h3 className="detail-title">Verified emissions by year</h3>
          <DataTable label="Verified emissions by year" rows={v.years} rowKey={(y) => `${y.scheme}${y.year}`} tools={false} columns={[
            { key: 'scheme', header: 'Registry', cell: (y) => schemeLabel(y.scheme), width: '120px' },
            { key: 'year', header: 'Year', align: 'right', cell: (y) => y.year, width: '90px' },
            { key: 'tonnes', header: 'Verified emissions (t CO2e)', align: 'right', cell: (y) => y.tonnes.toLocaleString() },
            { key: 'sites', header: 'Sites', align: 'right', cell: (y) => y.sites, width: '90px' },
          ]} />
        </>
      )}

      {editor && (
        <>
          {v.suggestions.length > 0 && (<><h3 className="detail-title">Suggested account holders</h3>{holders(v.suggestions, 'Suggested account holders', 'link')}</>)}
          <div className="inline-form card registry-search">
            <label className="field grow">Search the registries by account holder name
              <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void search() }} placeholder="Company name" />
            </label>
            <button type="button" className="btn" onClick={() => void search()} disabled={query.trim().length < 2}>Search</button>
          </div>
          {found && holders(found.filter((f) => !v.linked.some((l) => l.scheme === f.scheme && l.holderKey === f.holderKey)), 'Registry search results', 'link')}
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  )
}
