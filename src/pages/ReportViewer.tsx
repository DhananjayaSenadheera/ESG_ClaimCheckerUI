import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { rankFixFirst, VERDICTS, type CheckView, type ClaimResult } from '../api/checks'
import { useLoad } from '../api/companies'
import { calm, type Flow } from '../components/flow'
import { FlowLine } from '../components/FlowLine'
import { Select } from '../components/Select'
import { loadPdf, renderPage, type Pdf } from '../pdf'
import { BandPills } from './FixFirst'
import { curve, RELATION, SOURCE, trailOf, type Placed, type Stop } from './proofTrail'
import { pdfPageUrl, type Focus } from './viewerContext'

type MapData = { pages: { page: number; width: number; height: number }[]; quotes: Placed[]
  /** Where the claims' evidence is. Missing on older API responses. */
  evidence?: Placed[] }
type Pin = { box: Placed; claim: ClaimResult; n: number | null; at: { x: number; y: number } }

const verdictLabel = (v: string) => VERDICTS.find((x) => x.verdict === v)?.label ?? v
/** How long Play stays on each stop. */
const STOP_MS = 3500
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
 * marker on the claim the person opened. The claim is shown above the page with its proof trail: the stops from the
 * claim to each piece of its evidence, drawn on the page and played one by one on request.
 */
export function ReportViewer({ check, focus, onSelect }: { check: CheckView; focus: Focus | null; onSelect: (key: string | null, page: number, evidence?: number | null) => void }) {
  const [load] = useLoad<MapData>(`/api/v1/checks/${encodeURIComponent(check.id)}/map`)
  const [pdf, setPdf] = useState<Pdf | null>(null)
  const [pdfError, setPdfError] = useState(false)
  const [zoom, setZoom] = useState(1)
  // The thumbnails close on any move, so what was opened is never hidden behind them.
  const [pagesAt, setPagesAt] = useState<number | null>(null)
  const showPages = pagesAt !== null && pagesAt === (focus?.nonce ?? 0)
  const [fit, setFit] = useState(560)
  const area = useRef<HTMLDivElement>(null)
  const marker = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let live = true
    loadPdf(`/api/v1/reports/${encodeURIComponent(check.reportId)}/file`).then((d) => { if (live) { setPdf(d); setPdfError(false) } }, () => { if (live) setPdfError(true) })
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
  // Before anything is opened, the pane shows number 1 of "Fix this first", marked.
  const claim = focus ? (focus.key ? check.claims.find((c) => c.key === focus.key) ?? null : null) : first?.claim ?? null
  const pin = claim ? pins.find((p) => p.claim.key === claim.key) ?? null : null
  const [still, setStill] = useState(false) // the lines stay stopped from page to page
  const trail = useMemo(() => (claim && load.state === 'ready' ? trailOf(claim, pin?.box ?? null, load.data.evidence ?? []) : []), [claim, pin, load])
  const stop = trail.find((s) => s.evidence === (focus?.evidence ?? null)) ?? null
  const page = stop?.box?.page ?? focus?.page ?? first?.box.page ?? 1
  const size = load.state === 'ready' ? load.data.pages[page - 1] : undefined
  const width = Math.round(fit * zoom)

  // Play moves the focus itself and remembers which move it made: any other move, from anywhere, ends it.
  const nonce = focus?.nonce ?? 0
  const [played, setPlayed] = useState<number | null>(null)
  const playing = played !== null && played === nonce
  const stops = trail.filter((s) => s.page !== null)
  const goTo = (s: Stop) => { if (claim && s.page !== null) onSelect(claim.key, s.page, s.evidence) }
  const at = stops.findIndex((s) => s === stop)
  // Goes on from where it was paused; from the claim or the last stop it starts at the beginning.
  const play = () => { goTo(at > 0 && at < stops.length - 1 ? stops[at + 1] : stops[0]); setPlayed(nonce + 1) }
  const step = useEffectEvent(() => {
    const next = stops[at + 1]
    if (next) { goTo(next); setPlayed(nonce + 1) } else setPlayed(null)
  })
  // One timer per stop, so a redraw in between does not start the wait again.
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(step, STOP_MS)
    return () => clearTimeout(timer)
  }, [playing, nonce])

  // Bring the marker into view whenever a claim is opened or the zoom changes.
  useEffect(() => {
    const m = marker.current
    const el = area.current
    if (!m || !el) return
    const top = m.offsetTop + m.offsetHeight / 2 - el.clientHeight / 2
    const left = m.offsetLeft + m.offsetWidth / 2 - el.clientWidth / 2
    el.scrollTo?.({ top: Math.max(0, top), left: Math.max(0, left), behavior: calm() ? 'auto' : 'smooth' })
  }, [focus?.nonce, zoom, claim?.key, page, width])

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

  const height = size ? Math.round(width * (size.height / size.width)) : 0
  const lines = useMemo(() => linesOn(trail, page, width, height), [trail, page, width, height])

  return (
    <section className="viewer" aria-label="Report">
      <div className="viewer-bar" role="toolbar" aria-label="Report controls">
        <button type="button" className={`btn small${showPages ? ' on' : ''}`} aria-pressed={showPages} onClick={() => setPagesAt(showPages ? null : focus?.nonce ?? 0)}>Pages</button>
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

      {claim ? (
        <div className="viewer-claim" aria-label="Selected claim" role="group">
          {pin && pin.n !== null && <span className={`rank band-${claim.score?.band}`}>{pin.n}</span>}
          <div className="viewer-claim-text">
            <p className="viewer-claim-title">{claim.claim}</p>
            <p className="form-hint">
              Page {pin?.box.page ?? claim.page} · {verdictLabel(claim.verdict)}{claim.score?.fixFirst ? ` · fix first: ${claim.score.fixFirst}` : ''}
            </p>
            {trail.length > 0 && <Trail stops={trail} current={stop} playing={playing} onPick={goTo} onPlay={play} onPause={() => setPlayed(null)} />}
          </div>
          <BandPills c={claim} />
          <button type="button" className="btn small icon" onClick={() => onSelect(null, page)} aria-label="Close the claim">×</button>
        </div>
      ) : (
        <div className="viewer-claim muted"><p className="form-hint">Choose a claim on the left, or a pin on the page, to see it here.</p></div>
      )}

      {showPages && load.state === 'ready' && (
        <PageGrid pdf={pdf} pages={load.data.pages} info={pageInfo} current={page}
          onPick={go} />
      )}
      <div className="viewer-area" ref={area} hidden={showPages} tabIndex={0} role="region" aria-label={`Page ${page} of the report`}
        onKeyDown={(e) => {
          if (e.key === '+' || e.key === '=') setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zoomIndex + 1)])
          else if (e.key === '-') setZoom(ZOOMS[Math.max(0, zoomIndex - 1)])
          else if (e.key === 'PageDown' || e.key === 'ArrowRight') go(page + 1)
          else if (e.key === 'PageUp' || e.key === 'ArrowLeft') go(page - 1)
        }}>
        {load.state === 'loading' && <p className="form-hint viewer-note" role="status">Opening the report…</p>}
        {(load.state === 'error' || pdfError) && (
          <div className="viewer-note" role="alert">
            <p className="form-error">The report could not be shown.</p>
            {/* A full reload also picks up the newest version of the PDF reader. */}
            <button type="button" className="btn" onClick={() => window.location.reload()}>Try again</button>
          </div>
        )}
        {load.state === 'ready' && size && <TrailAway stops={trail} page={page} onPick={goTo} still={still} onStill={lines.length > 0 ? () => setStill(!still) : null} />}
        {load.state === 'ready' && size && (
          <PageCanvas pdf={pdf} page={page} width={width} aspect={size.height / size.width}>
            {pins.filter((p) => p.box.page === page).map((p) => (
              <button key={p.claim.key} type="button"
                className={`map-pin band-${p.claim.score?.band ?? 'none'}${p.n === null ? ' dot' : ''}${claim?.key === p.claim.key ? ' active' : ''}`}
                style={{ left: `max(${(p.at.x * 100).toFixed(2)}%, 24px)`, top: `${p.at.y * 100}%` }}
                aria-label={`${p.n !== null ? `Number ${p.n}, ` : ''}${p.claim.claim}`} aria-pressed={claim?.key === p.claim.key}
                title={p.claim.claim} onClick={() => onSelect(p.claim.key, p.box.page)}>
                {p.n ?? ''}
              </button>
            ))}
            <TrailOnPage key={`${claim?.key}-${page}`} stops={trail} lines={lines} current={stop} still={still} page={page} width={width} height={height} />
            {stop?.box && <span ref={marker} key={focus?.nonce} className={`claim-marker${stop.relation ? ` t-${stop.relation}` : ''}`} aria-hidden="true" style={place(stop.box)} />}
          </PageCanvas>
        )}
      </div>
    </section>
  )
}

const place = (b: Placed) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.width * 100}%`, height: `${b.height * 100}%` })
const stopName = (s: Stop) => (s.relation ? RELATION[s.relation] ?? s.relation : 'Claim')

/** The stops of a claim's proof trail in order, with Play. Sources outside the report are named but have no page to open. */
function Trail({ stops, current, playing, onPick, onPlay, onPause }: {
  stops: Stop[]; current: Stop | null; playing: boolean; onPick: (s: Stop) => void; onPlay: () => void; onPause: () => void
}) {
  if (stops.length === 1) return <p className="form-hint trail-none">No evidence was found for this claim, so there is no proof trail.</p>
  const lost = current && current.page !== null && !current.box
  return (
    <div className="trail" role="group" aria-label="Proof trail">
      {stops.filter((s) => s.page !== null).length > 1 && (
        <button type="button" className="btn small" onClick={playing ? onPause : onPlay}>{playing ? 'Pause' : 'Play the trail'}</button>
      )}
      <ol className="trail-stops">
        {stops.map((s) => (
          <li key={s.evidence ?? 'claim'}>
            {s.page === null
              ? <span className={`trail-stop outside t-${s.relation}`}>{s.evidence! + 1} {stopName(s)} · {SOURCE[s.source!] ?? s.source}</span>
              : <button type="button" className={`trail-stop${s.relation ? ` t-${s.relation}` : ''}`} aria-current={s === current ? 'step' : undefined} onClick={() => onPick(s)}>{s.evidence === null ? '' : `${s.evidence + 1} `}{stopName(s)} · page {s.page}</button>}
          </li>
        ))}
      </ol>
      {lost && <p className="form-hint" role="status">These words could not be marked on the page. Read page {current.page} to find them.</p>}
    </div>
  )
}

type TrailLine = Flow & { evidence: number; relation: string }

/** The lines on the open page. None on a page without the claim, or where the evidence is the claim's own words. */
function linesOn(stops: Stop[], page: number, width: number, height: number): TrailLine[] {
  const from = stops[0]?.box
  if (from?.page !== page) return []
  return stops.flatMap((s) => {
    const line = s.relation && s.box?.page === page ? curve(from, s.box, width, height) : null
    return line ? [{ ...line, evidence: s.evidence!, relation: s.relation! }] : []
  })
}

/** The trail on the open page: a box round each stop, numbered as in the list, and dots that flow from the claim to its evidence. */
function TrailOnPage({ stops, lines, current, still, page, width, height }: { stops: Stop[]; lines: TrailLine[]; current: Stop | null; still: boolean; page: number; width: number; height: number }) {
  const [drawn, setDrawn] = useState<ReadonlySet<number>>(new Set())
  // Once stopped, lines are simply there: moving them again does not draw them again.
  const [stopped, setStopped] = useState(still)
  if (still && !stopped) setStopped(true)
  const claim = stops.find((s) => s.evidence === null)
  if (!claim || stops.length === 1) return null
  const here = stops.filter((s) => s.box?.page === page)
  // On a narrow box, the label above it would cover an arrow head that comes from above.
  const hidesHead = (s: Stop) => s.box!.width * width < 220 && lines.some((l) => l.evidence === s.evidence && l.turn === 90)
  return (
    <>
      {lines.length > 0 && (
        <svg className={`trail-lines${still ? ' still' : ''}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          {lines.map((l, i) => (
            <FlowLine key={l.evidence} line={l} className={`t-${l.relation}`} delay={0.3 + i * 0.35}
              covered={!stopped && !calm() && !drawn.has(l.evidence)} onDrawn={() => setDrawn((x) => new Set(x).add(l.evidence))} />
          ))}
        </svg>
      )}
      {here.map((s) => (
        <span key={s.evidence ?? 'claim'} className={`trail-box${s.relation ? ` t-${s.relation}` : ''}`} aria-hidden="true" style={place(s.box!)}>
          {s.relation && <span className={`trail-label${hidesHead(s) ? ' under' : ''}`}>{s.evidence! + 1}{s === current ? ` ${stopName(s)}` : ''}</span>}
        </span>
      ))}
    </>
  )
}

/** Where the trail goes on: from the claim's page, each other page with evidence; from an evidence page, back to the claim. Also stops the lines on this page. */
function TrailAway({ stops, page, onPick, still, onStill }: { stops: Stop[]; page: number; onPick: (s: Stop) => void; still: boolean; onStill: (() => void) | null }) {
  if (stops.length < 2) return null
  const [claim, ...evidence] = stops
  const away = claim.page === page ? evidence.filter((s) => s.page !== null && s.page !== page) : [claim]
  const pages = [...new Set(away.map((s) => s.page!))].sort((a, b) => a - b)
  if (pages.length === 0 && !onStill) return null
  return (
    <div className="trail-away">
      {pages.map((p) => {
        const there = away.filter((s) => s.page === p)
        const same = there.every((s) => s.relation === there[0].relation)
        return (
          <button key={p} type="button" className={`trail-tag${same && there[0].relation ? ` t-${there[0].relation}` : ''}`} onClick={() => onPick(there[0])}>
            {p < page ? '← ' : ''}{there[0].relation ? `Evidence ${there.map((s) => s.evidence! + 1).join(', ')}` : 'Claim'} on page {p}{p > page ? ' →' : ''}
          </button>
        )
      })}
      {onStill && <button type="button" className="btn small flow-still" onClick={onStill}>{still ? 'Move the lines' : 'Stop the lines'}</button>}
    </div>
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
