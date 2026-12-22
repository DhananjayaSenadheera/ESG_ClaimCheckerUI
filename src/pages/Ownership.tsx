import { useLoad } from '../api/companies'
import { BoundaryWarning } from './BoundaryWarning'

type OwnershipView = {
  match: 'Belongs' | 'Other' | 'NotFound' | 'Unavailable'
  lei: string | null; legalName: string | null; entityStatus: string | null
  parentLei: string | null; parentName: string | null; parentCountry: string | null; checkedAt: string | null; sameName: boolean
}

const gleifRecord = (lei: string) => `https://search.gleif.org/#/record/${encodeURIComponent(lei)}`

/**
 * Who owns a registry account holder, from GLEIF (the global company ID register): its group parent, and whether that
 * is the company on this page. Shown beside each holder so nobody has to search other sites before linking.
 */
export function Ownership(props: { companyId: string; holder: string; country: string | null }) {
  return (
    <span className="owner-cell">
      <GleifOwner {...props} />
      <BoundaryWarning companyId={props.companyId} name={props.holder} />
    </span>
  )
}

function GleifOwner({ companyId, holder, country }: { companyId: string; holder: string; country: string | null }) {
  const q = `holder=${encodeURIComponent(holder)}${country ? `&country=${encodeURIComponent(country)}` : ''}`
  const [load] = useLoad<OwnershipView>(`/api/v1/companies/${encodeURIComponent(companyId)}/registries/ownership?${q}`)
  if (load.state === 'loading') return <span className="owner-checking" role="status">Checking GLEIF…</span>
  if (load.state === 'error') return <span className="form-hint">Could not check</span>
  const o = load.data
  if (o.match === 'Unavailable') return <span className="form-hint" title="GLEIF could not be reached. Try again later.">GLEIF unavailable</span>
  if (o.match === 'NotFound') {
    return (
      <span className="owner">
        <span className="pill">No GLEIF record</span>
        <span className="claim-meta">Not every subsidiary has one. Check the company's list of subsidiaries in its annual report.</span>
      </span>
    )
  }
  const belongs = o.match === 'Belongs'
  return (
    <span className="owner">
      <span className={`pill ${belongs ? 'tone-ok' : 'tone-bad'}`}>{belongs ? 'Belongs to this company' : 'Another group'}</span>
      <span className="claim-meta">
        Group parent: {o.parentName}{o.parentCountry ? ` (${o.parentCountry})` : ''}
        {!o.sameName && o.legalName ? ` · closest GLEIF name: ${o.legalName}` : ''}
        {o.entityStatus && o.entityStatus !== 'ACTIVE' ? ` · ${o.entityStatus.toLowerCase()}` : ''}
        {o.lei && <> · <a className="link" href={gleifRecord(o.lei)} target="_blank" rel="noopener noreferrer">GLEIF record</a></>}
      </span>
    </span>
  )
}
