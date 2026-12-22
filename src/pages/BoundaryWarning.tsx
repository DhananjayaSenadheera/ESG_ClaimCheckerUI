import { kindLabel, type BoundaryMatch } from '../api/boundary'
import { useLoad } from '../api/companies'

/**
 * A warning beside something a person may link (an account holder, a ruling) when the company's latest report
 * says it leaves that business out, for example a joint venture. Shows nothing otherwise.
 */
export function BoundaryWarning({ companyId, name }: { companyId: string; name: string }) {
  const [load] = useLoad<BoundaryMatch>(`/api/v1/companies/${encodeURIComponent(companyId)}/boundary/match?name=${encodeURIComponent(name)}`)
  if (load.state !== 'ready' || load.data.status !== 'Outside' || !load.data.item) return null
  const { item, reportTitle } = load.data
  return (
    <span className="boundary-warning" role="note">
      <span className="pill tone-warn">Left out of the report{item.kind ? `: ${(kindLabel[item.kind] ?? item.kind).toLowerCase()}` : ''}</span>
      <span className="claim-meta">"{item.name}" is outside {reportTitle ?? 'the latest report'} (page {item.page}). Evidence about it is not evidence about the report.</span>
    </span>
  )
}
