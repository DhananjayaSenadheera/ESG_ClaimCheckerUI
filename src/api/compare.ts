import type { ClaimResult } from './checks'

export type ChangeKind = 'New' | 'Dropped' | 'Verdict changed' | 'Score changed' | 'Same'
export type ClaimChange = { kind: ChangeKind; a: ClaimResult | null; b: ClaimResult | null }

const words = (s: string) => new Set(s.toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1))

const overlap = (x: Set<string>, y: Set<string>) => {
  if (x.size === 0 || y.size === 0) return 0
  let shared = 0
  for (const w of x) if (y.has(w)) shared++
  return shared / (x.size + y.size - shared)
}

/** Claims in two checks are the same claim when their wording shares at least this much (words in common over all words). */
export const SAME_CLAIM = 0.5

/**
 * Pairs each claim of the newer check (b) with the closest claim of the older check (a) by wording, best pairs first,
 * each claim used once. What is left over is new (only in b) or dropped (only in a).
 */
export function compareClaims(a: ClaimResult[], b: ClaimResult[]): ClaimChange[] {
  const aw = a.map((c) => words(`${c.claim} ${c.quote}`))
  const bw = b.map((c) => words(`${c.claim} ${c.quote}`))
  const pairs: { s: number; i: number; j: number }[] = []
  for (let j = 0; j < b.length; j++) for (let i = 0; i < a.length; i++) {
    const s = overlap(aw[i], bw[j])
    if (s >= SAME_CLAIM) pairs.push({ s, i, j })
  }
  pairs.sort((x, y) => y.s - x.s)
  const usedA = new Set<number>(), usedB = new Set<number>()
  const out: ClaimChange[] = []
  for (const { i, j } of pairs) {
    if (usedA.has(i) || usedB.has(j)) continue
    usedA.add(i); usedB.add(j)
    const ca = a[i], cb = b[j]
    const kind: ChangeKind = ca.verdict !== cb.verdict ? 'Verdict changed'
      // A score that only one check has is not a change: the other check was made without scoring.
      : ca.score && cb.score && (ca.score.value !== cb.score.value || ca.score.band !== cb.score.band) ? 'Score changed' : 'Same'
    out.push({ kind, a: ca, b: cb })
  }
  b.forEach((c, j) => { if (!usedB.has(j)) out.push({ kind: 'New', a: null, b: c }) })
  a.forEach((c, i) => { if (!usedA.has(i)) out.push({ kind: 'Dropped', a: c, b: null }) })
  return out
}
