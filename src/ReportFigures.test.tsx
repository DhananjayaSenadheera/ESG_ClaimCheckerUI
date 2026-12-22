import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { CheckView, ReportFigure } from './api/checks'
import { ReportFigures } from './pages/ReportFigures'

const figure: ReportFigure = { page: 90, quote: 'In 2025 we retired 5.8 million carbon credits.', year: 2025, stated: 5_800_000, found: 8_479_427, outcome: 'SourceHigher', source: 'OffsetRegistry', asOf: '2026-06-01' }
const show = (figures?: ReportFigure[]) =>
  render(<MemoryRouter><ReportFigures check={{ id: 'k', reportId: 'r', claims: [], figures } as unknown as CheckView} /></MemoryRouter>)

describe('carbon credit figures beside the registries', () => {
  it('shows a difference as something to look into, with the page and both numbers', () => {
    show([figure, { ...figure, page: 91, year: 2024, outcome: 'Same' }, { ...figure, page: 92, year: 2023, outcome: 'SourceLower' }])
    const rows = within(screen.getByRole('table', { name: 'Carbon credits retired: the report and the offset registries' }).querySelector('tbody')!).getAllByRole('row')
    for (const words of ['5,800,000', '8,479,427', 'Look into it', 'customers’ credits', '1 Jun 2026']) expect(rows[0]).toHaveTextContent(words)
    expect(rows[1]).toHaveTextContent('the number the report gives')
    expect(rows[2]).toHaveTextContent('Many retirements name nobody')
    expect(screen.getByText(/not proof that the report is wrong/)).toBeInTheDocument()
  })

  it('shows nothing when there is nothing to compare, or on an older response', () => {
    expect(show([]).container).toBeEmptyDOMElement()
    expect(show().container).toBeEmptyDOMElement()
  })
})
