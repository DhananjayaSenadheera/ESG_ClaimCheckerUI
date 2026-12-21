import { useEffect, useState } from 'react'
import { api } from './client'

export type ClaimResult = {
  page: number; quote: string; claim: string; claimType: string; factLabel: string; verdict: string; reason: string
  /** Claude's plain-words summary, checked by code. Null until written, or when it did not pass the checks. */
  explanation: string | null
  evidence: { page: number | null; quote: string; relation: string; reason: string; source: string }[]
  rules: { ruleCode: string; outcome: string; reason: string }[]
}

export type CheckView = {
  id: string; reportId: string; state: string; startedAt: string; completedAt: string | null; failureReason: string | null
  modelId: string; promptVersion: string; ruleSetVersions: string[]; replayHash: string | null; claims: ClaimResult[]
}

export type CheckProgress = { id: string; state: string; failureReason: string | null; replayHash: string | null; finished: boolean }

/** The steps a check moves through, in order, with what a person sees for each. */
export const STEPS = [
  { state: 'Queued', label: 'Waiting to start', hint: 'Up to three checks run at once; the rest wait their turn.' },
  { state: 'Extracting', label: 'Claude is reading the report', hint: 'Finds the claims and the evidence, page by page. A long report takes a few minutes.' },
  { state: 'Scoring', label: 'Checking the claims', hint: 'Code matches each claim to its evidence, runs the rules and seals the result.' },
  { state: 'Explaining', label: 'Writing plain-words summaries', hint: 'Claude explains each finding; code rejects any number or wording the result does not back.' },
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
 * Returns the latest progress; `null` until the first answer.
 */
export function useCheckProgress(checkId: string, initial: CheckProgress | null, pollMs = 2000): CheckProgress | null {
  const [progress, setProgress] = useState<CheckProgress | null>(initial)
  const done = progress?.finished ?? false

  useEffect(() => {
    if (done) return
    let live = true
    if (typeof EventSource !== 'undefined') {
      const source = new EventSource(`/api/v1/checks/${encodeURIComponent(checkId)}/events`)
      source.addEventListener('progress', (e) => {
        const p = JSON.parse((e as MessageEvent<string>).data) as CheckProgress
        if (live) setProgress(p)
        if (p.finished) source.close()
      })
      // The stream ends when the check stops; any other error is retried by the browser itself.
      return () => { live = false; source.close() }
    }
    const tick = async () => {
      const res = await api<CheckView>(`/api/v1/checks/${encodeURIComponent(checkId)}`)
      if (!live || !res.ok) return
      const c = res.data
      setProgress({ id: c.id, state: c.state, failureReason: c.failureReason, replayHash: c.replayHash, finished: FINISHED.includes(c.state) })
    }
    void tick()
    const timer = setInterval(() => void tick(), pollMs)
    return () => { live = false; clearInterval(timer) }
  }, [checkId, done, pollMs])

  return progress
}

export type SignOffView = { decision: 'SignedOff' | 'SentBack'; by: string; note: string | null; at: string }
export type SignOffState = { history: SignOffView[]; canDecide: boolean; whyNot: string | null }
export type AwaitingSignOff = { checkId: string; companyId: string; company: string; report: string; year: number; startedAt: string; startedBy: string; claims: number }

export const decideSignOff = (checkId: string, decision: 'SignedOff' | 'SentBack', note: string) =>
  api(`/api/v1/checks/${encodeURIComponent(checkId)}/sign-off`, { method: 'POST', body: { decision, note: note.trim() || null } })

export const canSignOff = (roles: string[]) => roles.includes('Admin') || roles.includes('Reviewer')
