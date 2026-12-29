import type { ApiResult } from './client'

export type SupplierSummary = {
  id: string; name: string; companyNumber: string | null; legalName: string | null; status: string | null; statusDetail: string | null
  checkedAt: string | null; parentOutcome: ParentOutcome | null; parentName: string | null
}
export type ParentOutcome = 'Found' | 'NoneNamed' | 'NoRecord'
export type SupplierCompany = {
  number: string; confirmedBy: string; confirmedAt: string; legalName: string; status: string | null; statusDetail: string | null
  type: string | null; incorporatedOn: string | null; ceasedOn: string | null; address: string | null; retrievedAt: string
}
export type SupplierParent = {
  outcome: ParentOutcome; lei: string | null; leiStatus: string | null; kind: 'Ultimate' | 'Direct' | null
  parentLei: string | null; name: string | null; country: string | null; reason: string | null; retrievedAt: string
}
/** `step` counts the decisions; it goes back with the next one, so nobody decides over one they have not seen. */
export type SupplierView = { id: string; name: string; step: number; company: SupplierCompany | null; parent: SupplierParent | null }
export type Suggestions = { retrievedAt: string; total: number; companies: { number: string; name: string; status: string | null; incorporatedOn: string | null; address: string | null }[] }

/** No answer from a register, from the server or from the network: this says nothing about the company. */
export const notChecked = (res: ApiResult<unknown>) => !res.ok && (res.status === 0 || res.status === 429 || res.status >= 500)

export const companiesHouseRecord = (number: string) => `https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(number)}`
export const gleifRecord = (lei: string) => `https://search.gleif.org/#/record/${encodeURIComponent(lei)}`

/** Codes of the registers in plain words. One we do not know is shown as it came, without its dashes. */
const plain = (code: string) => { const s = code.replace(/[-_]/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1) }

const STATUS: Record<string, string> = {
  liquidation: 'In liquidation', receivership: 'In receivership', administration: 'In administration',
  'voluntary-arrangement': 'In a voluntary arrangement with creditors', 'insolvency-proceedings': 'In insolvency proceedings', 'converted-closed': 'Converted or closed',
}
const DETAIL: Record<string, string> = {
  'active-proposal-to-strike-off': 'Active, may be struck off', 'transferred-from-uk': 'Moved out of the UK',
  'petition-to-restore-dissolved': 'Dissolved, someone has asked to restore it', 'transformed-to-se': 'Became a European company', 'converted-to-plc': 'Became a public company',
}
const TYPE: Record<string, string> = {
  ltd: 'Private limited company', plc: 'Public limited company', llp: 'Limited liability partnership', 'limited-partnership': 'Limited partnership',
  'private-unlimited': 'Private unlimited company', 'private-limited-guarant-nsc': 'Private company limited by guarantee',
  'private-limited-guarant-nsc-limited-exemption': 'Private company limited by guarantee', 'oversea-company': 'Overseas company', 'uk-establishment': 'UK establishment of an overseas company',
}

export const companyType = (type: string) => TYPE[type] ?? plain(type)
export const statusText = (status: string | null, detail: string | null = null) => (detail && (DETAIL[detail] ?? plain(detail))) || (status ? STATUS[status] ?? plain(status) : 'Not given')
export const statusTone = (status: string | null, detail: string | null = null) =>
  !status ? '' : ['dissolved', 'closed', 'converted-closed', 'removed'].includes(status) ? 'tone-bad' : ['active', 'open', 'registered'].includes(status) && !detail ? 'tone-ok' : 'tone-warn'

/** Why GLEIF names no parent, in the words of its reporting exceptions. */
export function noParentReason(reason: string | null): string {
  switch (reason) {
    case null: return 'GLEIF gives no reason.'
    case 'NON_CONSOLIDATING': return 'The company says that no other company includes it in its group accounts.'
    case 'NATURAL_PERSONS': return 'The company says that it is controlled by people, not by another company.'
    case 'NO_KNOWN_PERSON': return 'The company says that it knows of nobody who controls it.'
    case 'NO_LEI': return 'It has a parent, but the parent has no record in GLEIF, so its name is not given.'
    case 'NON_PUBLIC': case 'BINDING_LEGAL_COMMITMENTS': case 'LEGAL_OBSTACLES': case 'DISCLOSURE_DETRIMENTAL': case 'DETRIMENT_NOT_EXCLUDED': case 'CONSENT_NOT_OBTAINED':
      return 'It may have a parent, but this is not made public.'
    default: return `Reason given: ${plain(reason)}.`
  }
}

export const parentText = (outcome: ParentOutcome | null, name: string | null) =>
  outcome === 'Found' ? name ?? '' : outcome === 'NoneNamed' ? 'No parent named' : outcome === 'NoRecord' ? 'No GLEIF record' : 'Not checked'

export const checkedOn = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
