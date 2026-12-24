import { api, type ApiResult } from './client'

/** A place in the text, in UTF-16 units, as both the server and JavaScript count. */
export type Place = { start: number; length: number }
export type Source = { market: string; title: string; place: string; url: string }
export type Reason = { code: string; risky: boolean; title: string; why: string; reason: string; saferWording: string; sources: Source[] }
export type LabelClaim = { answer: 'SayItThisWay' | 'DontSayItYet'; places: Place[]; sentence: Place; reasons: Reason[]; proof: string }
/** Fractions of the picture. */
export type Box = { left: number; top: number; width: number; height: number }
export type Line = Place & { box: Box | null }
export type LabelAnswer = {
  note: string; rulesVersion: string; rulesCheckedOn: string; expertChecked: boolean
  claims: LabelClaim[]; notSure: { words: string; place: Place | null }[]; leftOut: number; notListed: number
}
export type LabelCheckView = {
  id: string; kind: 'Text' | 'Page' | 'Picture'; market: Market; state: 'Queued' | 'Running' | 'Done' | 'Failed'
  createdAt: string; completedAt: string | null; deletedOn: string
  pageAddress: string | null; text: string | null; textCut: boolean; lines: Line[]
  answer: LabelAnswer | null; problem: { code: string; message: string } | null
}
export type Market = 'Uk' | 'Eu' | 'Both'
type WordingRule = { code: string; title: string; why: string; saferWording: string; count: number; places: (Place & { reason: string })[] }
export type WordingAnswer = { note: string; risky: WordingRule[]; needsProof: WordingRule[] }

export const MAX_TEXT = 20_000
const CHECKS = '/api/v1/labels/checks'

/** A request that also ends by itself, so one that hangs cannot hold up the page. */
async function within<T>(ms: number, signal: AbortSignal | undefined, path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<ApiResult<T>> {
  const own = new AbortController()
  const stop = () => own.abort()
  const timer = setTimeout(stop, ms)
  if (signal?.aborted) stop()
  signal?.addEventListener('abort', stop)
  try {
    return await api<T>(path, { ...init, signal: own.signal })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}

export const getLabelCheck = (id: string, signal?: AbortSignal) => within<LabelCheckView>(20_000, signal, `${CHECKS}/${encodeURIComponent(id)}`)
export const deleteLabelCheck = (id: string) => within<void>(20_000, undefined, `${CHECKS}/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const checkWording = (text: string, signal: AbortSignal) => within<WordingAnswer>(10_000, signal, '/api/v1/labels/wording', { method: 'POST', body: { text } })

export type LabelInput = { text: string } | { url: string } | { picture: Blob }

/** Starts a full check, or gives back the one this workspace already has of the same input. */
export async function startLabelCheck(input: LabelInput, market: Market, signal: AbortSignal): Promise<ApiResult<LabelCheckView>> {
  let init: { method: string; body?: unknown; form?: FormData } = { method: 'POST', body: { ...input, market } }
  if ('picture' in input) {
    const form = new FormData()
    form.append('market', market)
    form.append('picture', input.picture, 'label.jpg')
    init = { method: 'POST', form }
  }
  const res = await within<LabelCheckView>(90_000, signal, CHECKS, init)
  if (res.ok) return res
  if (res.status === 0) return { ...res, error: 'The answer did not reach us. Check your connection and send it again: the same label is never checked twice.' }
  // Said by the web server in front, whose own limit is for reports.
  if (res.status === 413 && res.error.includes('50 MB')) return { ...res, error: 'The picture is too large. Send one of at most 5 MB.' }
  return res
}
