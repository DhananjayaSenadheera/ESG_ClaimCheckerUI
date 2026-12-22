import { pdfPageUrl, useViewer } from './viewerContext'

/** A page number that opens the page in the report pane (with the claim's indicator), or in a new tab where there is no pane. */
export function PageLink({ reportId, page, claimKey, evidence = null, children, className = 'link' }: {
  reportId: string; page: number; claimKey?: string; evidence?: number | null; children?: React.ReactNode; className?: string
}) {
  const viewer = useViewer()
  const text = children ?? page
  if (!viewer) return <a className={className} href={pdfPageUrl(reportId, page)} target="_blank" rel="noopener">{text}</a>
  const active = viewer.focus?.page === page && (claimKey ? viewer.focus?.key === claimKey && viewer.focus.evidence === evidence : true)
  return (
    <button type="button" className={`${className} link-button${active ? ' is-open' : ''}`} aria-pressed={active}
      aria-label={children === undefined ? `Show page ${page} in the report` : undefined}
      onClick={() => { if (claimKey) viewer.openClaim(claimKey, page, evidence); else viewer.openPage(page); viewer.reveal() }}>
      {text}
    </button>
  )
}
