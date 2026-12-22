import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { rankFixFirst, VERDICTS, type CheckView, type ClaimResult } from '../api/checks'
import { useLoad } from '../api/companies'
import { Select } from '../components/Select'
import { loadPdf, renderPage, type Pdf } from '../pdf'
import { BandPills } from './FixFirst'
import { pdfPageUrl, type Focus } from './viewerContext'

type Box = { key: string; page: number; x: number; y: number; width: number; height: number; exact: boolean }
type MapData = { pages: { page: number; width: number; height: number }[]; quotes: Box[] }
type Pin = { box: Box; claim: ClaimResult; n: number | null; at: { x: number; y: number } }

const verdictLabel = (v: string) => VERDICTS.find((x) => x.verdict === v)?.label ?? v
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3]

/** Pins sit just left of a quote's first line, and move down a little when they would cover another. */
function layout(pins: Omit<Pin, 'at'>[]): Pin[] {
  const placed: Pin[] = []
  for (const p of [...pins].sort((a, b) => a.box.page - b.box.page || a.box.y - b.box.y || a.box.x - b.box.x)) {
    const at = { x: p.box.x, y: p.box.y + Math.min(p.box.height, 0.02) / 2 }
    while (placed.some((q) => q.box.page === p.box.page && Math.abs(q.at.x - at.x) < 0.03 && Math.abs(q.at.y - at.y) < 0.03)) at.y += 0.03
    placed.push({ ...p, at })
  }
  return placed
}

/**
 * The report beside the results: one page at a time, zoomable, with a pin on every claim's words and an animated
 * marker on the claim the person opened. The claim is shown above the page.
 */
export function ReportViewer({ check, focus, onSelect }: { check: CheckView; focus: Focus | null; onSelect: (key: string | null, page: number) => void }) {
  const [load] = useLoad<MapData>(`/api/v1/checks/${encodeURIComponent(check.id)}/map`)
  const [pdf, setPdf] = useState<Pdf | null>(null)
  const [pdfError, setPdfError] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [showPages, setShowPages] = useState(false)
  const [fit, setFit] = useState(560)
  const area = useRef<HTMLDivElement>(null)
  const marker = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let live = true
    loadPdf(`/api/v1/reports/${encodeURIComponent(check.reportId)}/file`).then((d) => { if (live) setPdf(d) }, () => { if (live) setPdfError(true) })
    return () => { live = false }
  }, [check.reportId])

  // "Fit width" follows the pane's width.
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const measure = () => setFit(Math.max(240, el.clientWidth - 40))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pins = useMemo<Pin[]>(() => {
    if (load.state !== 'ready') return []
    const rank = new Map(rankFixFirst(check.claims).map((c, i) => [c.key, i + 1]))
    const byKey = new Map(check.claims.map((c) => [c.key, c]))
    return layout(load.data.quotes.flatMap((box) => {
      const claim = byKey.get(box.key)
      return claim ? [{ box, claim, n: rank.get(box.key) ?? null }] : []
    }))
  }, [load, check.claims])

  const pageCount = load.state === 'ready' ? load.data.pages.length : 0
  const first = pins.filter((p) => p.n !== null).sort((a, b) => a.n! - b.n!)[0]
  const page = focus?.page ?? first?.box.page ?? 1
  // Before anything is opened, the pane shows number 1 of "Fix this first", marked.
  const selected = focus ? (focus.key ? pins.find((p) => p.claim.key === focus.key) ?? null : null) : first ?? null
  const size = load.state === 'ready' ? load.data.pages[page - 1] : undefined
  const width = Math.round(fit * zoom)

  // Bring the marker into view whenever a claim is opened or the zoom changes.
  useEffect(() => {
    const m = marker.current
    const el = area.current
    if (!m || !el) return
    const top = m.offsetTop + m.offsetHeight / 2 - el.clientHeight / 2
    const left = m.offsetLeft + m.offsetWidth / 2 - el.clientWidth / 2
    el.scrollTo?.({ top: Math.max(0, top), left: Math.max(0, left), behavior: 'smooth' })
  }, [focus?.nonce, zoom, selected?.claim.key, width])

  const issuePages = useMemo(() => {
    const counts = new Map<number, number>()
    for (const p of pins) if (p.n !== null) counts.set(p.box.page, (counts.get(p.box.page) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => a[0] - b[0])
  }, [pins])
  // Per page: how many claims to fix, and the worst band among them, for the thumbnails.
  const pageInfo = useMemo(() => {
    const info = new Map<number, { fix: number; worst: string | null }>()
    const rank = { High: 3, Medium: 2, Low: 1 } as Record<string, number>
    for (const p of pins) {
      if (p.n === null) continue
      const cur = info.get(p.box.page) ?? { fix: 0, worst: null }
      const band = p.claim.score?.band ?? null
      info.set(p.box.page, { fix: cur.fix + 1, worst: band && (!cur.worst || rank[band] > rank[cur.worst]) ? band : cur.worst })
    }
    return info
  }, [pins])
  const zoomIndex = ZOOMS.indexOf(zoom)
  const go = (p: number) => onSelect(null, Math.min(Math.max(1, p), pageCount || 1))

  return (
    <section className="viewer" aria-label="Report">
      <div className="viewer-bar" role="toolbar" aria-label="Report controls">
        <button type="button" className={`btn small${showPages ? ' on' : ''}`} aria-pressed={showPages} onClick={() => setShowPages((s) => !s)}>Pages</button>
        <div className="viewer-group">
          <button type="button" className="btn small icon" onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Previous page">‹</button>
          <span className="viewer-pageno" aria-live="polite">Page {page}{pageCount ? ` of ${pageCount}` : ''}</span>
          <button type="button" className="btn small icon" onClick={() => go(page + 1)} disabled={!pageCount || page >= pageCount} aria-label="Next page">›</button>
        </div>
        {issuePages.length > 0 && (
          <div className="viewer-issues">
            <Select size="sm" ariaLabel="Pages with claims to fix" value={issuePages.some(([p]) => p === page) ? String(page) : ''} placeholder="Pages to fix…"
              options={issuePages.map(([p, n]) => ({ value: String(p), label: `Page ${p} · ${n} to fix` }))} onChange={(v) => go(Number(v))} />
          </div>
        )}
        <div className="viewer-group viewer-zoom">
          <button type="button" className="btn small icon" onClick={() => setZoom(ZOOMS[Math.max(0, zoomIndex - 1)])} disabled={zoomIndex <= 0} aria-label="Zoom out">−</button>
          <span className="viewer-zoom-value" aria-live="polite">{Math.round(zoom * 100)}%</span>
          <button type="button" className="btn small icon" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zoomIndex + 1)])} disabled={zoomIndex >= ZOOMS.length - 1} aria-label="Zoom in">+</button>
          <button type="button" className="btn small" onClick={() => setZoom(1)} disabled={zoom === 1}>Fit</button>
          <a className="btn small icon" href={pdfPageUrl(check.reportId, page)} target="_blank" rel="noopener" aria-label="Open the PDF in a new tab" title="Open the PDF in a new tab">↗</a>
        </div>
      </div>

      {selected ? (
        <div className="viewer-claim" aria-label="Selected claim" role="group">
          {selected.n !== null && <span className={`rank band-${selected.claim.score?.band}`}>{selected.n}</span>}
          <div className="viewer-claim-text">
            <p className="viewer-claim-title">{selected.claim.claim}</p>
            <p className="form-hint">
              Page {selected.box.page} · {verdictLabel(selected.claim.verdict)}{selected.claim.score?.fixFirst ? ` · fix first: ${selected.claim.score.fixFirst}` : ''}
            </p>
          </div>
          <BandPills c={selected.claim} />
          <button type="button" className="btn small icon" onClick={() => onSelect(null, page)} aria-label="Close the claim">×</button>
        </div>
      ) : (
        <div className="viewer-claim muted"><p className="form-hint">Choose a claim on the left, or a pin on the page, to see it here.</p></div>
      )}

      {showPages && load.state === 'ready' && (
        <PageGrid pdf={pdf} pages={load.data.pages} info={pageInfo} current={page}
          onPick={(p) => { setShowPages(false); go(p) }} />
      )}
      <div className="viewer-area" ref={area} hidden={showPages} tabIndex={0} role="region" aria-label={`Page ${page} of the report`}
        onKeyDown={(e) => {
          if (e.key === '+' || e.key === '=') setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zoomIndex + 1)])
          else if (e.key === '-') setZoom(ZOOMS[Math.max(0, zoomIndex - 1)])
          else if (e.key === 'PageDown' || e.key === 'ArrowRight') go(page + 1)
          else if (e.key === 'PageUp' || e.key === 'ArrowLeft') go(page - 1)
        }}>
        {load.state === 'loading' && <p className="form-hint viewer-note" role="status">Opening the report…</p>}
        {(load.state === 'error' || pdfError) && <p className="form-error viewer-note" role="alert">The report could not be shown.</p>}
        {load.state === 'ready' && size && (
          <PageCanvas pdf={pdf} page={page} width={width} aspect={size.height / size.width}>
            {pins.filter((p) => p.box.page === page).map((p) => (
              <button key={p.claim.key} type="button"
                className={`map-pin band-${p.claim.score?.band ?? 'none'}${p.n === null ? ' dot' : ''}${selected?.claim.key === p.claim.key ? ' active' : ''}`}
                style={{ left: `max(${(p.at.x * 100).toFixed(2)}%, 24px)`, top: `${p.at.y * 100}%` }}
                aria-label={`${p.n !== null ? `Number ${p.n}, ` : ''}${p.claim.claim}`} aria-pressed={selected?.claim.key === p.claim.key}
                title={p.claim.claim} onClick={() => onSelect(p.claim.key, p.box.page)}>
                {p.n ?? ''}
              </button>
            ))}
            {selected && selected.box.page === page && (
              <span ref={marker} key={focus?.nonce} className="claim-marker" aria-hidden="true"
                style={{ left: `${selected.box.x * 100}%`, top: `${selected.box.y * 100}%`, width: `${selected.box.width * 100}%`, height: `${selected.box.height * 100}%` }} />
            )}
          </PageCanvas>
        )}
      </div>
    </section>
  )
}

/** One page drawn by pdf.js at the given width, with children placed on top in page fractions. */
function PageCanvas({ pdf, page, width, aspect, children }: { pdf: Pdf | null; page: number; width: number; aspect: number; children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (pdf && canvas.current) void renderPage(pdf, page, canvas.current, width).catch(() => undefined)
  }, [pdf, page, width])
  return (
    <div className="viewer-page" style={{ width, height: Math.round(width * aspect) }}>
      <canvas ref={canvas} aria-hidden="true" />
      {children}
    </div>
  )
}

/**
 * Every page of the report as a thumbnail, marked with how many claims on it are on the "Fix this first" list and
 * edged in the worst band's colour, so it shows at a glance where the problems cluster.
 */
function PageGrid({ pdf, pages, info, current, onPick }: {
  pdf: Pdf | null; pages: { page: number; width: number; height: number }[]; info: Map<number, { fix: number; worst: string | null }>
  current: number; onPick: (page: number) => void
}) {
  const [onlyIssues, setOnlyIssues] = useState(info.size > 0)
  const shown = pages.filter((p) => !onlyIssues || info.has(p.page))
  const total = [...info.values()].reduce((a, b) => a + b.fix, 0)
  return (
    <div className="page-grid" role="region" aria-label="Pages of the report">
      <div className="page-grid-head">
        <span className="form-hint">{total} to fix on {info.size} of {pages.length} pages</span>
        <label className="map-toggle"><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} /> Only pages to fix</label>
      </div>
      <ul className="page-grid-list">
        {shown.map((p) => {
          const i = info.get(p.page)
          return (
            <li key={p.page}>
              <button type="button" className={`page-thumb${i?.worst ? ` band-${i.worst}` : ''}${p.page === current ? ' current' : ''}`}
                aria-label={`Page ${p.page}${i ? `, ${i.fix} to fix` : ''}`} aria-current={p.page === current ? 'page' : undefined} onClick={() => onPick(p.page)}>
                <Thumb pdf={pdf} page={p.page} aspect={p.height / p.width} />
                {i && <span className={`thumb-badge band-${i.worst ?? 'none'}`}>{i.fix}</span>}
              </button>
              <span className="thumb-label">Page {p.page}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const THUMB_WIDTH = 120

/** A small page drawing, made when it scrolls into view. */
function Thumb({ pdf, page, aspect }: { pdf: Pdf | null; page: number; aspect: number }) {
  const holder = useRef<HTMLSpanElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (visible || !holder.current) return
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setVisible(true) }, { rootMargin: '300px' })
    io.observe(holder.current)
    return () => io.disconnect()
  }, [visible])
  useEffect(() => {
    if (pdf && visible && canvas.current) void renderPage(pdf, page, canvas.current, THUMB_WIDTH).catch(() => undefined)
  }, [pdf, visible, page])
  return <span ref={holder} className="thumb-page" style={{ width: THUMB_WIDTH, height: Math.round(THUMB_WIDTH * aspect) }}><canvas ref={canvas} aria-hidden="true" /></span>
}
