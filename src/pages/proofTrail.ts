import type { ClaimResult } from '../api/checks'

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

/**
 * The curve from the claim to a piece of evidence on the same page, in pixels: from the facing edges
 * when one sits above the other. Side by side it arcs over the row, so it does not strike through the words. Null when the two overlap (the same words are both).
 */
export function curve(from: Area, to: Area, width: number, height: number): string | null {
  const a = { l: from.x * width, r: (from.x + from.width) * width, t: from.y * height, b: (from.y + from.height) * height }
  const z = { l: to.x * width, r: (to.x + to.width) * width, t: to.y * height, b: (to.y + to.height) * height }
  const mid = (p: number, q: number) => (p + q) / 2
  const f = (...n: number[]) => n.map((v) => v.toFixed(1)).join(' ')
  if (a.b <= z.t || z.b <= a.t) {
    const down = a.b <= z.t
    const [x1, y1, x2, y2] = [mid(a.l, a.r), down ? a.b : a.t, mid(z.l, z.r), down ? z.t : z.b]
    return `M ${f(x1, y1)} C ${f(x1, mid(y1, y2))} ${f(x2, mid(y1, y2))} ${f(x2, y2)}`
  }
  if (a.r <= z.l || z.r <= a.l) {
    const [x1, x2] = [mid(a.l, a.r), mid(z.l, z.r)]
    const top = Math.max(4, Math.min(a.t, z.t) - Math.min(60, Math.abs(x2 - x1) * 0.2))
    return `M ${f(x1, a.t)} C ${f(x1, top)} ${f(x2, top)} ${f(x2, z.t)}`
  }
  return null
}
