import { api } from './client'

export type BoundaryItem = { name: string; kind: string | null; quote: string; page: number; quoteFound: boolean }

/** What a report says it covers (its reporting boundary), read from its own pages. */
export type Boundary = {
  reportId: string; reportTitle: string; reportYear: number; found: boolean; approach: string; summary: string | null
  included: BoundaryItem[]; excluded: BoundaryItem[]; pagesRead: number[]; readAt: string
}

export type BoundaryMatch = { status: 'Outside' | 'NotListed' | 'NoBoundary'; item: BoundaryItem | null; reportId: string | null; reportTitle: string | null }

export const readBoundary = (reportId: string) => api<Boundary>(`/api/v1/reports/${encodeURIComponent(reportId)}/boundary`, { method: 'POST' })

export const approachLabel: Record<string, string> = {
  OperationalControl: 'Operational control: what the company runs',
  FinancialControl: 'Financial control: the group in its accounts',
  EquityShare: 'Equity share: in proportion to ownership',
  Other: 'Another approach',
  NotStated: 'Not stated',
}

export const kindLabel: Record<string, string> = {
  JointVenture: 'Joint venture', Associate: 'Associate', Franchise: 'Franchise', Divested: 'Sold or demerged', Acquired: 'Bought in the year', Other: 'Left out',
}
