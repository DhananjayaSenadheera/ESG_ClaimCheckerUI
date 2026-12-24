import type { Box, LabelClaim, Line, Place } from '../api/labels'

const end = (p: Place) => p.start + p.length
const inside = (p: Place, text: string) => p.start >= 0 && p.length > 0 && end(p) <= text.length

export const wordsAt = (text: string, p: Place | undefined) => (p && inside(p, text) ? text.slice(p.start, end(p)) : '')

/** A piece of the text. `claims` are the claims it belongs to; `starts` those whose first place begins here. */
export type Piece = { at: number; text: string; claims: number[]; starts: number[] }

/** Claims can overlap, so the text is cut into pieces that do not. */
export function piecesOf(text: string, claims: LabelClaim[]): Piece[] {
  const places = claims.flatMap((c, claim) => c.places.filter((p) => inside(p, text)).map((p) => ({ p, claim })))
  const cuts = [...new Set([0, text.length, ...places.flatMap(({ p }) => [p.start, end(p)])])].sort((a, b) => a - b)
  return cuts.slice(0, -1).map((at, i) => ({
    at,
    text: text.slice(at, cuts[i + 1]),
    claims: [...new Set(places.filter(({ p }) => p.start <= at && end(p) >= cuts[i + 1]).map((x) => x.claim))],
    starts: claims.flatMap((c, claim) => (c.places[0]?.start === at && inside(c.places[0], text) ? [claim] : [])),
  }))
}

/** The boxes on the picture: one for each line of the label that holds a claim, with the claims on it. */
export function boxesOf(lines: Line[], claims: LabelClaim[]): { box: Box; claims: number[]; starts: number[] }[] {
  const seen = new Set<number>()
  return lines.flatMap((line) => {
    if (!line.box) return []
    const here = claims.flatMap((c, i) => (c.places.some((p) => p.start < end(line) && line.start < end(p)) ? [i] : []))
    const starts = here.filter((i) => !seen.has(i))
    starts.forEach((i) => seen.add(i))
    return here.length ? [{ box: line.box, claims: here, starts }] : []
  })
}
