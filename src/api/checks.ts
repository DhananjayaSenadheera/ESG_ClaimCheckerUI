import { useEffect, useState } from 'react'
import { useSession } from '../auth/session'
import { api } from './client'

/** What the step 3 verifier found about a claim's explanation. */
export type ExplanationCheck = { verified: boolean; flag: string | null; removed: boolean }

/** A claim's score from the private method, computed on the server: value 0 to 100, band, and the principle to fix first. */
export type ClaimScore = { value: number; band: 'Low' | 'Medium' | 'High'; fixFirst: string | null; prohibitedInEu: boolean }

export type ClaimResult = {
  key: string; page: number; quote: string; claim: string; claimType: string; factLabel: string; verdict: string; reason: string
  /** Claude's plain-words summary, checked by code. Null until written, or when it did not pass the checks. */
  explanation: string | null
  /** Null before the verifier has run. */
  explanationCheck: ExplanationCheck | null
  evidence: { page: number | null; quote: string; relation: string; reason: string; source: string }[]
  rules: { ruleCode: string; outcome: string; reason: string }[]
  /** Null when the check has no scores (made before scoring, or without the private parameters). */
  score?: ClaimScore | null
  /** About greenhouse gas emissions, so it has the four carbon tests too. Missing on older API responses. */
  carbon?: boolean
}

export const OUTCOME: Record<string, string> = { Met: 'Met', Failed: 'Failed', NotTestable: 'Not testable' }
/** Failed rules first, then the ones that could not be tested. */
export const RULE_ORDER = ['Failed', 'NotTestable', 'Met']

/** What kind of claim it is, for people: carbon footprint claims are a type of their own. */
export const claimTypeLabel = (c: ClaimResult) => (c.carbon ? `Carbon: ${c.claimType}` : c.claimType)

/** "Fix this first": claims EU rules prohibit, then the highest scores, then by page. Low-band claims are left off. */
export const rankFixFirst = (claims: ClaimResult[]) =>
  claims
    .filter((c) => c.score && (c.score.prohibitedInEu || c.score.band !== 'Low'))
    .sort((a, b) => Number(b.score!.prohibitedInEu) - Number(a.score!.prohibitedInEu) || b.score!.value - a.score!.value || a.page - b.page || a.key.localeCompare(b.key))

export type CheckView = {
  id: string; reportId: string; state: string; startedAt: string; completedAt: string | null; failureReason: string | null
  modelId: string; promptVersion: string; ruleSetVersions: string[]; replayHash: string | null; claims: ClaimResult[]
  /** What was checked: the company and the report. Missing on older API responses. */
  subject?: { companyId: string; company: string; report: string; year: number } | null
  /** The step a failed check stopped at. Null unless it failed; missing on older API responses. */
  failedStep?: string | null
  /** Figures the report states as background, beside an outside source's figure for the same year. Missing on older API responses. */
  figures?: ReportFigure[] | null
}

export type ReportFigure = { page: number; quote: string; year: number; stated: number; found: number; outcome: 'Same' | 'SourceHigher' | 'SourceLower'; source: string; asOf: string }

/** Any check, running, failed or finished, for lists and search. */
export type CheckListItem = { checkId: string; companyId: string; company: string; report: string; year: number; state: string; startedAt: string; claims: number }

export type CheckProgress = { id: string; state: string; failureReason: string | null; replayHash: string | null; finished: boolean }

/** The steps a check moves through, in order, with what a person sees for each. */
export const STEPS = [
  { state: 'Queued', label: 'Waiting to start', hint: 'Up to three checks run at once; the rest wait their turn.' },
  { state: 'Extracting', label: 'Claude is reading the report', hint: 'Finds the claims and the evidence, page by page. A long report takes a few minutes.' },
  { state: 'Scoring', label: 'Checking the claims', hint: 'Code matches each claim to its evidence, runs the rules and seals the result.' },
  { state: 'Explaining', label: 'Writing summaries', hint: 'Claude explains each finding; code rejects any number or wording the result does not back.' },
  { state: 'Verifying', label: 'Verifying the summaries', hint: 'A separate Claude pass, with no tools, rereads every summary against its finding and flags anything not backed.' },
  { state: 'ReadyForSignOff', label: 'Ready', hint: 'The result is sealed and ready for review.' },
] as const

export const FINISHED = ['ReadyForSignOff', 'SignedOff', 'SentBack', 'Failed']

export const stateLabel = (state: string) =>
  state === 'Failed' ? 'Failed' : state === 'SignedOff' ? 'Signed off' : state === 'SentBack' ? 'Sent back'
    : STEPS.find((s) => s.state === state)?.label ?? state

export const VERDICTS = [
  { verdict: 'Supported', label: 'Supported' },
  { verdict: 'PartlySupported', label: 'Partly supported' },
  { verdict: 'Contradicted', label: 'Contradicted' },
  { verdict: 'NotSupported', label: 'Not supported' },
  { verdict: 'InsufficientEvidence', label: 'Not enough evidence' },
] as const

export const startCheck = (reportId: string) => api<CheckView>(`/api/v1/reports/${encodeURIComponent(reportId)}/checks`, { method: 'POST' })
export const retryCheck = (checkId: string) => api<CheckView>(`/api/v1/checks/${encodeURIComponent(checkId)}/retry`, { method: 'POST' })

/**
 * Follows a check while it runs: the live event stream where the browser has one, otherwise a short poll.
 * Returns the latest progress; `null` until the first answer. When the session has ended, the person signs in first.
 */
export function useCheckProgress(checkId: string, initial: CheckProgress | null, pollMs = 2000): CheckProgress | null {
  const [progress, setProgress] = useState<CheckProgress | null>(initial)
  const done = progress?.finished ?? false
  const { refresh } = useSession()

  useEffect(() => {
    if (done) return
    let live = true
    /** Shows how far the check is, and says whether to go on, not to, or to ask again later. */
    const ask = async (): Promise<'follow' | 'stop' | 'later'> => {
      const res = await api<CheckView>(`/api/v1/checks/${encodeURIComponent(checkId)}`)
      if (!live) return 'stop'
      if (!res.ok) {
        if (res.status === 401) void refresh()
        return [401, 403, 404].includes(res.status) ? 'stop' : 'later'
      }
      const c = res.data
      const finished = FINISHED.includes(c.state)
      setProgress({ id: c.id, state: c.state, failureReason: c.failureReason, replayHash: c.replayHash, finished })
      return finished ? 'stop' : 'follow'
    }
    if (typeof EventSource !== 'undefined') {
      let source: EventSource
      let again: ReturnType<typeof setTimeout> | undefined
      const open = () => {
        source = new EventSource(`/api/v1/checks/${encodeURIComponent(checkId)}/events`)
        source.addEventListener('progress', (e) => {
          const p = JSON.parse((e as MessageEvent<string>).data) as CheckProgress
          if (live) setProgress(p)
          if (p.finished) source.close()
        })
        // A lost connection is retried by the browser itself, but not an error answer, such as while the server restarts.
        source.addEventListener('error', () => { if (live && source.readyState === EventSource.CLOSED) again = setTimeout(resume, 5000) })
      }
      // The stream does not say what the error was, so ask for the check first: signed out, no access and not found are final.
      const resume = async () => {
        const next = await ask()
        if (!live) return
        if (next === 'follow') open()
        else if (next === 'later') again = setTimeout(resume, 5000)
      }
      open()
      return () => { live = false; clearTimeout(again); source.close() }
    }
    void ask()
    const timer = setInterval(() => void ask(), pollMs)
    return () => { live = false; clearInterval(timer) }
  }, [checkId, done, pollMs, refresh])

  return progress
}

export type SignOffView = { decision: 'SignedOff' | 'SentBack'; by: string; note: string | null; at: string }
export type SignOffState = { history: SignOffView[]; canDecide: boolean; whyNot: string | null }
export type AwaitingSignOff = { checkId: string; companyId: string; company: string; report: string; year: number; startedAt: string; startedBy: string; claims: number }

export const decideSignOff = (checkId: string, decision: 'SignedOff' | 'SentBack', note: string) =>
  api(`/api/v1/checks/${encodeURIComponent(checkId)}/sign-off`, { method: 'POST', body: { decision, note: note.trim() || null } })

export const removeExplanation = (checkId: string, claimKey: string) =>
  api(`/api/v1/checks/${encodeURIComponent(checkId)}/claims/${encodeURIComponent(claimKey)}/remove-explanation`, { method: 'POST' })

/** Flagged explanations still shown: sign-off waits until there are none. */
export const openFlags = (claims: ClaimResult[]) => claims.filter((c) => c.explanationCheck?.flag && c.explanation).length

export const canSignOff = (roles: string[]) => roles.includes('Admin') || roles.includes('Reviewer')
