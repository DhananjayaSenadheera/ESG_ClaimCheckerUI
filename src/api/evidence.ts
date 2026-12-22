import { api } from './client'

export type SbtiSnapshot = { id: string; retrievedAt: string; sourceUpdatedAt: string | null; rows: number; fileHash: string; url: string }
export type SbtiRecord = { key: string; name: string; location: string | null; sector: string | null; nearTermStatus: string | null; netZeroStatus: string | null; datePublished: string | null }
export type CompanySbti = { snapshot: SbtiSnapshot | null; decision: 'Undecided' | 'Matched' | 'NotListed' | 'NotInLatest'; record: SbtiRecord | null; decidedAt: string | null; suggestions: SbtiRecord[] }

export const importSbti = (file?: File) => {
  if (!file) return api<SbtiSnapshot>('/api/v1/evidence/sbti/import', { method: 'POST' })
  const form = new FormData()
  form.append('file', file)
  return api<SbtiSnapshot>('/api/v1/evidence/sbti/import', { method: 'POST', form })
}

export const decideSbti = (companyId: string, key: string | null) =>
  api(`/api/v1/companies/${encodeURIComponent(companyId)}/sbti`, { method: 'PUT', body: { key } })

export const searchSbti = (q: string) => api<SbtiRecord[]>(`/api/v1/evidence/sbti/search?q=${encodeURIComponent(q)}`)

/** "Targets set" → ok, "Committed" → warn, "Commitment Removed" → bad. */
export const statusTone = (s: string | null) => {
  const v = (s ?? '').toLowerCase()
  if (!v) return 'none'
  if (v.includes('remov') || v.includes('expired')) return 'bad'
  if (v.includes('validated') || v.includes('targets set') || v.includes('target set')) return 'ok'
  if (v.includes('commit')) return 'warn'
  return 'none'
}

export type RegistrySource = { scheme: 'EU' | 'UK'; source: string; latest: SbtiSnapshot | null }
export type RegistryHolder = { scheme: 'EU' | 'UK'; holderKey: string; holder: string; sites: number; country: string | null; byRegistrationNumber: boolean }
export type RegistryYear = { scheme: 'EU' | 'UK'; year: number; tonnes: number; sites: number }
export type CompanyRegistries = { hasData: boolean; linked: RegistryHolder[]; suggestions: RegistryHolder[]; years: RegistryYear[]; notListedSchemes: string[] }

export const importEu = (emissions?: File, operators?: File) => {
  if (!emissions && !operators) return api<SbtiSnapshot[]>('/api/v1/evidence/registries/eu/import', { method: 'POST' })
  const form = new FormData()
  if (emissions) form.append('emissions', emissions)
  if (operators) form.append('operators', operators)
  return api<SbtiSnapshot[]>('/api/v1/evidence/registries/eu/import', { method: 'POST', form })
}

export const importUk = (file?: File) => {
  if (!file) return api<SbtiSnapshot>('/api/v1/evidence/registries/uk/import', { method: 'POST' })
  const form = new FormData()
  form.append('file', file)
  return api<SbtiSnapshot>('/api/v1/evidence/registries/uk/import', { method: 'POST', form })
}

export const decideRegistry = (companyId: string, scheme: string, holderKey: string, linked: boolean) =>
  api(`/api/v1/companies/${encodeURIComponent(companyId)}/registries`, { method: 'PUT', body: { scheme, holderKey, linked } })

export const searchRegistries = (q: string) => api<RegistryHolder[]>(`/api/v1/evidence/registries/search?q=${encodeURIComponent(q)}`)

export const schemeLabel = (s: string) => (s === 'UK' ? 'UK ETS' : 'EU ETS')

export type OffsetName = { nameKey: string; name: string; credits: number; firstYear: number | null; lastYear: number | null }
export type CompanyOffsets = { hasData: boolean; asOf: string | null; linked: OffsetName[]; suggestions: OffsetName[]; years: { year: number; registry: string; credits: number }[] }

export const importOffsets = (file?: File) => {
  if (!file) return api<SbtiSnapshot>('/api/v1/evidence/offsets/import', { method: 'POST' })
  const form = new FormData()
  form.append('file', file)
  return api<SbtiSnapshot>('/api/v1/evidence/offsets/import', { method: 'POST', form })
}

export const decideOffsetName = (companyId: string, nameKey: string, linked: boolean) =>
  api(`/api/v1/companies/${encodeURIComponent(companyId)}/offsets`, { method: 'PUT', body: { nameKey, linked } })

export const searchOffsets = (q: string) => api<OffsetName[]>(`/api/v1/evidence/offsets/search?q=${encodeURIComponent(q)}`)

export type RulingHit = { body: 'ASA' | 'CMA'; url: string; title: string; outcome: string | null; date: string | null; summary: string | null; environmental: boolean }
export type Ruling = { body: 'ASA' | 'CMA'; url: string; title: string; outcome: string; date: string; media: string | null; summary: string | null; environmental: boolean; retrievedAt: string }

export const searchRulings = (companyId: string, words?: string) =>
  api<RulingHit[]>(`/api/v1/companies/${encodeURIComponent(companyId)}/rulings/search${words ? `?q=${encodeURIComponent(words)}` : ''}`)

export const linkRuling = (companyId: string, url: string, linked: boolean) =>
  api(`/api/v1/companies/${encodeURIComponent(companyId)}/rulings`, { method: 'PUT', body: { url, linked } })

/** "Upheld" → bad, "Not upheld" → ok, undertakings/orders → bad, the rest neutral. */
export const outcomeTone = (o: string | null) => {
  const v = (o ?? '').toLowerCase()
  if (v.startsWith('not upheld')) return 'ok'
  if (v.startsWith('upheld') || v.includes('undertaking') || v.includes('order') || v.includes('enforcement')) return 'bad'
  return 'none'
}
