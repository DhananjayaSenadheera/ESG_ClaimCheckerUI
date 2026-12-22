import { api } from './client'

// Everything people read about the score (question texts, part names, levels) comes from the server.
export type Choice = { value: string; label: string }
/** How sure an answer is, and what it must come with. */
export type Sureness = Choice & { needs?: 'file' | 'source' | null }
export type Question = { key: string; text: string; kind: 'YesNo' | 'Assurance' | 'Percent' | 'Number' | 'Year'; unit: string | null; note: string | null }
export type QuestionTopic = { key: string; name: string; pillar: string; groups: { name: string; questions: Question[] }[] }
export type CompanyForm = { topics: QuestionTopic[]; sureness: Sureness[]; severities: Choice[] }

export type Answer = {
  id: string; key: string; value: number; certainty: string; source: string | null; enteredAt: string; fileId: string | null; fileName: string | null
  /** What a second person decided about this answer; null until someone has looked at it. */
  check: 'Confirmed' | 'SentBack' | null; checkNote: string | null; checkedBy: string | null; mine: boolean
}
export type AnswerInput = { key: string; value: number | null; certainty: string | null; source: string | null; fileId: string | null }
export type ProofFile = { id: string; name: string; report: boolean; pages: number; uploadedAt: string }

export type Controversy = { id: string; topic: string; severity: string; title: string; date: string; remediatedPercent: number; source: string | null }

// "upper" is null when the server gives no range (the score is held back or lowered).
export type TopicScore = { name: string; pillar: string; score: number; upper: number | null; confidence: number; parts: { name: string; strength: string }[]; note: string | null; answered: number; checked: number }
export type CompanyScore = {
  id: string; year: number; at: string; score: number; upper: number | null; confidence: number; provisional: boolean; level: string
  answered: number; questions: number; heldBackBy: string[]; pillars: { name: string; score: number }[]; topics: TopicScore[]
  proveFirst: string[]; improveFirst: string[]; riskyClaims: number; checked: number; sentBack: number
}
export type ScoreSummary = { id: string; year: number; at: string; score: number; upper: number | null; confidence: number; level: string }
export type CompanyEsg = {
  ready: boolean; industries: Choice[]; profile: { industry: string; ownCompany: boolean; decidedAt: string } | null
  years: number[]; controversies: Controversy[]; latest: CompanyScore | null; history: ScoreSummary[]
}

export const esgUrl = (companyId: string) => `/api/v1/companies/${encodeURIComponent(companyId)}/esg`

export const saveProfile = (companyId: string, industry: string, ownCompany: boolean) =>
  api(`${esgUrl(companyId)}/profile`, { method: 'PUT', body: { industry, ownCompany } })

export const saveAnswers = (companyId: string, year: number, answers: AnswerInput[]) =>
  api<{ changed: number }>(`${esgUrl(companyId)}/answers`, { method: 'PUT', body: { year, answers } })

export const uploadAnswers = (companyId: string, year: number, file: File) => {
  const form = new FormData()
  form.append('year', String(year))
  form.append('file', file)
  return api<{ changed: number }>(`${esgUrl(companyId)}/file`, { method: 'POST', form })
}

export const addProof = (companyId: string, file: File) => {
  const form = new FormData()
  form.append('file', file)
  return api<ProofFile>(`${esgUrl(companyId)}/files`, { method: 'POST', form })
}

export const checkAnswer = (companyId: string, answerId: string, decision: 'Confirmed' | 'SentBack', note: string | null) =>
  api(`${esgUrl(companyId)}/answers/${encodeURIComponent(answerId)}/check`, { method: 'POST', body: { decision, note } })

export const addControversy = (companyId: string, c: Omit<Controversy, 'id'>) => api(`${esgUrl(companyId)}/controversies`, { method: 'POST', body: c })
export const updateControversy = (companyId: string, { id, ...c }: Controversy) => api(`${esgUrl(companyId)}/controversies/${encodeURIComponent(id)}`, { method: 'PUT', body: c })
export const removeControversy = (companyId: string, id: string) => api(`${esgUrl(companyId)}/controversies/${encodeURIComponent(id)}`, { method: 'DELETE' })

export const calculate = (companyId: string, year: number) => api<CompanyScore>(`${esgUrl(companyId)}/scores`, { method: 'POST', body: { year } })
export const replayScore = (companyId: string, scoreId: string) =>
  api<{ same: boolean; parametersChanged: boolean }>(`${esgUrl(companyId)}/scores/${encodeURIComponent(scoreId)}/replay`, { method: 'POST' })
