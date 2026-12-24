import type { ClaimResult } from '../api/checks'
import { TIP, type Flow } from '../components/flow'

/** A box on a page, as fractions of the page from its top left. */
export type Area = { x: number; y: number; width: number; height: number }
export type Placed = Area & { key: string; page: number; exact: boolean; evidence?: number | null }

/** One stop on a claim's proof trail. */
export type Stop = {
  /** Null for the claim itself; else the position in its evidence list. */
  evidence: number | null
  relation: string | null
  /** Null for a source outside the report. */
  page: number | null
  /** Null when the words could not be found on the page. */
  box: Placed | null
  source: string | null
}

export const RELATION: Record<string, string> = { Supports: 'Supports', Contradicts: 'Contradicts', Partial: 'Partly' }
export const SOURCE: Record<string, string> = { Sbti: 'SBTi target dashboard', EtsRegistry: 'Emissions trading registry', OffsetRegistry: 'Carbon offset registries', Asa: 'ASA ruling', Cma: 'CMA case', Report: 'Report' }

/** The claim, then each piece of its evidence, in the order the check lists them. */
export function trailOf(claim: ClaimResult, claimBox: Placed | null, evidence: Placed[]): Stop[] {
  return [
    { evidence: null, relation: null, page: claimBox?.page ?? claim.page, box: claimBox, source: null },
    ...claim.evidence.map((e, i) => {
      const box = e.page === null ? null : evidence.find((b) => b.key === claim.key && b.evidence === i) ?? null
      return { evidence: i, relation: e.relation, page: box?.page ?? e.page, box, source: e.page === null ? e.source : null }
    }),
  ]
}

/** The arrow head's length for this many free pixels: at most half, so the dots still have a way to go. */
const head = (free: number) => Math.min(TIP, free / 2)
/** Below this gap there is no room for a line, and none is needed: the boxes are next to each other. */
const CLOSE = 8

/**
 * The curve from the claim to a piece of evidence on the same page, in pixels: from the facing edges
 * when one sits above the other. Side by side it arcs over the row, so it does not strike through the words. At the top of a page it goes
 * under the row instead. Null when the two overlap (the same words are both) or almost touch.
 */
export function curve(from: Area, to: Area, width: number, height: number): Flow | null {
  const a = { l: from.x * width, r: (from.x + from.width) * width, t: from.y * height, b: (from.y + from.height) * height }
  const z = { l: to.x * width, r: (to.x + to.width) * width, t: to.y * height, b: (to.y + to.height) * height }
  const mid = (p: number, q: number) => (p + q) / 2
  const f = (...n: number[]) => n.map((v) => v.toFixed(1)).join(' ')
  const apart = Math.max(z.l - a.r, a.l - z.r) >= CLOSE
  const gap = Math.max(z.t - a.b, a.t - z.b)
  if (gap >= CLOSE || (gap >= 0 && !apart)) {
    const down = a.b <= z.t
    const [x1, y1, x2, y2] = [mid(a.l, a.r), down ? a.b : a.t, mid(z.l, z.r), down ? z.t : z.b]
    if (gap < CLOSE) return null
    const size = head(Math.abs(y2 - y1))
    const end = down ? y2 - size : y2 + size
    return { d: `M ${f(x1, y1)} C ${f(x1, mid(y1, end))} ${f(x2, mid(y1, end))} ${f(x2, end)}`, tip: [x2, y2], turn: down ? 90 : -90, size }
  }
  if (apart) {
    const [x1, x2] = [mid(a.l, a.r), mid(z.l, z.r)]
    const arc = Math.min(60, Math.max(2 * TIP, Math.abs(x2 - x1) * 0.2))
    const over = Math.min(a.t, z.t) >= 2 * TIP
    const peak = over ? Math.max(4, Math.min(a.t, z.t) - arc) : Math.min(height - 4, Math.max(a.b, z.b) + arc)
    const [y1, y2] = over ? [a.t, z.t] : [a.b, z.b]
    const size = head(Math.abs(y2 - peak))
    return { d: `M ${f(x1, y1)} C ${f(x1, peak)} ${f(x2, peak)} ${f(x2, over ? y2 - size : y2 + size)}`, tip: [x2, y2], turn: over ? 90 : -90, size }
  }
  return null
}
