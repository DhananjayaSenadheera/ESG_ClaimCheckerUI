import { createContext, useContext } from 'react'

/** What the report pane on the check page shows: a claim (its page, with the indicator on its words) or a page. */
export type Focus = { key: string | null; page: number; nonce: number }

export type Viewer = { focus: Focus | null; openClaim: (key: string, page: number) => void; openPage: (page: number) => void
  /** Brings the report into view where it sits below the results (narrow screens). */
  reveal: () => void }

export const ViewerContext = createContext<Viewer | null>(null)

/** The report pane, when the page has one; null elsewhere, where page links open the PDF in a new tab instead. */
export const useViewer = () => useContext(ViewerContext)

export const pdfPageUrl = (reportId: string, page: number) => `/api/v1/reports/${encodeURIComponent(reportId)}/file#page=${page}`
