import { useEffect, useMemo, useRef, useState } from 'react'
import { rankFixFirst, VERDICTS, type CheckView, type ClaimResult } from '../api/checks'
import { useLoad } from '../api/companies'
import { loadPdf, renderPage, type Pdf } from '../pdf'
import { BandPills } from './FixFirst'

type Box = { key: string; page: number; x: number; y: number; width: number; height: number; exact: boolean }
type MapData = { pages: { page: number; width: number; height: number }[]; quotes: Box[] }
type Pin = { box: Box; claim: ClaimResult; n: number | null; at: { x: number; y: number } }

/** Where a pin sits: just left of the quote's first line, moved down a little when it would cover another pin. */
function layout(pins: Omit<Pin, 'at'>[]): Pin[] {
  const placed: Pin[] = []
  for (const p of [...pins].sort((a, b) => a.box.page - b.box.page || a.box.y - b.box.y || a.box.x - b.box.x)) {
    const at = { x: p.box.x, y: p.box.y + Math.min(p.box.height, 0.02) / 2 }
    while (placed.some((q) => q.box.page === p.box.page && Math.abs(q.at.x - at.x) < 0.04 && Math.abs(q.at.y - at.y) < 0.045)) at.y += 0.045
    placed.push({ ...p, at })
  }
  return placed
}

const verdictLabel = (v: string) => VERDICTS.find((x) => x.verdict === v)?.label ?? v
const pdfPage = (reportId: string, page: number) => `/api/v1/reports/${encodeURIComponent(reportId)}/file#page=${page}`
const THUMB = 168
const LARGE = 520

/**
 * Where the issues sit in the report, like a board view with numbered tags: page thumbnails with a pin on each
 * claim's quoted words. Numbered pins match the "Fix this first" list; small dots are the other claims.
 */
export function ReportMap({ check }: { check: CheckView }) {
  const [load] = useLoad<MapData>(`/api/v1/checks/${encodeURIComponent(check.id)}/map`)
  const [pdf, setPdf] = useState<Pdf | null>(null)
  const [pdfError, setPdfError] = useState(false)
  const [allPages, setAllPages] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    loadPdf(`/api/v1/reports/${encodeURIComponent(check.reportId)}/file`).then((d) => { if (live) setPdf(d) }, () => { if (live) setPdfError(true) })
    return () => { live = false }
  }, [check.reportId])

  const pins = useMemo<Pin[]>(() => {
    if (load.state !== 'ready') return []
    const rank = new Map(rankFixFirst(check.claims).map((c, i) => [c.key, i + 1]))
    const byKey = new Map(check.claims.map((c) => [c.key, c]))
    return layout(load.data.quotes.flatMap((box) => {
      const claim = byKey.get(box.key)
      return claim ? [{ box, claim, n: rank.get(box.key) ?? null }] : []
    }))
  }, [load, check.claims])

  if (load.state === 'loading') return <section className="card report-map" aria-label="Report map"><p className="form-hint map-pad" role="status">Placing the claims on the report…</p></section>
  if (load.state === 'error') return <section className="card report-map" aria-label="Report map"><p className="form-error map-pad" role="alert">{load.error}</p></section>

  const ranked = pins.filter((p) => p.n !== null).sort((a, b) => a.n! - b.n!)
  const perPage = new Map<number, Pin[]>()
  for (const p of pins) perPage.set(p.box.page, [...(perPage.get(p.box.page) ?? []), p])
  const rankedPages = [...new Set(ranked.map((p) => p.box.page))]
  const busiest = rankedPages.map((pg) => ({ pg, n: ranked.filter((p) => p.box.page === pg).length })).sort((a, b) => b.n - a.n || a.pg - b.pg)[0]
  const pages = load.data.pages.filter((p) => allPages || perPage.get(p.page)?.some((x) => x.n !== null))
  const current = pins.find((p) => p.claim.key === selected) ?? ranked[0] ?? null

  return (
    <section className="card report-map" aria-labelledby="report-map-title">
      <div className="card-head">
        <span id="report-map-title">Report map</span>
        <span className="form-hint">
          {ranked.length} to fix on {rankedPages.length} {rankedPages.length === 1 ? 'page' : 'pages'}
          {busiest ? ` · most on page ${busiest.pg} (${busiest.n})` : ''}
        </span>
        <label className="map-toggle">
          <input type="checkbox" checked={allPages} onChange={(e) => setAllPages(e.target.checked)} /> Show every page
        </label>
      </div>
      {pdfError && <p className="form-error map-pad" role="alert">The report could not be shown. The pins below still list where each claim is.</p>}
      <div className="map-body">
        <div className="map-grid" aria-label="Pages">
          {pages.map((pg) => (
            <figure key={pg.page} className="map-thumb">
              <PageView pdf={pdf} page={pg.page} width={THUMB} aspect={pg.height / pg.width}>
                {(perPage.get(pg.page) ?? []).map((p) => (
                  <PinButton key={p.claim.key} pin={p} active={current?.claim.key === p.claim.key} onSelect={() => setSelected(p.claim.key)} />
                ))}
              </PageView>
              <figcaption>Page {pg.page}</figcaption>
            </figure>
          ))}
          {pages.length === 0 && <p className="form-hint map-pad">No claim needs fixing first. Tick "Show every page" to see all the claims.</p>}
        </div>
        {current && (
          <aside className="map-detail" aria-label="Selected claim">
            <PageView pdf={pdf} page={current.box.page} width={LARGE} aspect={(load.data.pages[current.box.page - 1]?.height ?? 842) / (load.data.pages[current.box.page - 1]?.width ?? 595)}>
              <span className="map-highlight" style={{ left: `${current.box.x * 100}%`, top: `${current.box.y * 100}%`, width: `${current.box.width * 100}%`, height: `${current.box.height * 100}%` }} />
              <PinButton pin={{ ...current, at: { x: current.box.x, y: current.box.y + current.box.height / 2 } }} active onSelect={() => undefined} />
            </PageView>
            <div className="map-claim">
              <p className="map-claim-title">{current.n !== null && <span className={`rank band-${current.claim.score?.band}`}>{current.n}</span>} {current.claim.claim}</p>
              <p className="form-hint">Page {current.box.page} · {verdictLabel(current.claim.verdict)}{current.claim.score?.fixFirst ? ` · fix first: ${current.claim.score.fixFirst}` : ''}</p>
              <BandPills c={current.claim} />
              <blockquote className="quote">“{current.claim.quote}”</blockquote>
              <a className="link" href={pdfPage(check.reportId, current.box.page)} target="_blank" rel="noopener">Open page {current.box.page} of the report</a>
            </div>
          </aside>
        )}
      </div>
    </section>
  )
}

function PinButton({ pin, active, onSelect }: { pin: Pin; active: boolean; onSelect: () => void }) {
  const band = pin.claim.score?.band ?? 'Low'
  const label = `${pin.n !== null ? `Number ${pin.n}, ` : ''}page ${pin.box.page}: ${pin.claim.claim}`
  return (
    <button
      type="button"
      className={`map-pin band-${band}${pin.n === null ? ' dot' : ''}${active ? ' active' : ''}`}
      style={{ left: `max(${(pin.at.x * 100).toFixed(2)}%, 24px)`, top: `${pin.at.y * 100}%` }}
      aria-label={label}
      aria-pressed={active}
      title={pin.claim.claim}
      onClick={onSelect}
    >
      {pin.n ?? ''}
    </button>
  )
}

/** One page drawn by pdf.js, with children placed on top in page fractions. Draws when it scrolls into view. */
function PageView({ pdf, page, width, aspect, children }: { pdf: Pdf | null; page: number; width: number; aspect: number; children: React.ReactNode }) {
  const holder = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (visible || !holder.current) return
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setVisible(true) }, { rootMargin: '200px' })
    io.observe(holder.current)
    return () => io.disconnect()
  }, [visible])
  useEffect(() => {
    if (pdf && visible && canvas.current) void renderPage(pdf, page, canvas.current, width).catch(() => undefined)
  }, [pdf, visible, page, width])
  return (
    <div ref={holder} className="map-page" style={{ width, height: Math.round(width * aspect) }}>
      <canvas ref={canvas} aria-hidden="true" />
      {children}
    </div>
  )
}
