import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Select } from './Select'

/** One column of a {@link DataTable}. */
export type Column<T> = {
  key: string
  header: string
  /** What the cell shows. */
  cell: (row: T) => ReactNode
  /** The plain value used to sort and filter. Without it the column is neither sortable nor filterable. */
  value?: (row: T) => string | number | null | undefined
  /** Text search, or a pick list of the values the column holds. Defaults to none. */
  filter?: 'text' | 'select'
  /** Shown for a select filter in place of the raw value (for example "Partly supported" for PartlySupported). */
  optionLabel?: (value: string) => string
  align?: 'right'
  width?: string
}

type Sort = { key: string; dir: 'asc' | 'desc' } | null

type Props<T> = {
  /** Names the table for screen readers and tests. */
  label: string
  rows: T[]
  columns: Column<T>[]
  rowKey: (row: T) => string
  /** Details shown under a row when it is opened. Rows can be opened only when this is given. */
  expand?: (row: T) => ReactNode
  /** Says how to open a row, for screen readers ("Show evidence"). */
  expandLabel?: (row: T) => string
  /** Called when a row is opened (not when it is closed). */
  onExpand?: (row: T) => void
  empty?: ReactNode
  initialSort?: Sort
  /** What stands under the table and works on the rows that the filters leave, such as "Set all to ...". */
  footer?: (shown: T[]) => ReactNode
  /** On a phone each row is a card with its headers in front, so nobody has to scroll sideways to see what a row is about. */
  cards?: boolean
  /** Off for small tables that do not need the filter row or toolbar. */
  tools?: boolean
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v))

/**
 * The one table used across the app: full grid lines, sortable headers, a filter row under the
 * headers, a sticky header, a row count with "Clear filters", and rows that open
 * to show details.
 */
export function DataTable<T>({ label, rows, columns, rowKey, expand, expandLabel, onExpand, empty, initialSort = null, footer, cards = false, tools = true }: Props<T>) {
  const [sort, setSort] = useState<Sort>(initialSort)
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<Set<string>>(new Set())

  const options = useMemo(() => Object.fromEntries(columns.filter((c) => c.filter === 'select' && c.value).map((c) =>
    [c.key, [...new Set(rows.map((r) => text(c.value!(r))).filter(Boolean))].sort((a, b) => a.localeCompare(b))])), [columns, rows])

  const shown = useMemo(() => {
    let out = rows.filter((r) => columns.every((c) => {
      const f = filters[c.key]
      if (!f || !c.value) return true
      const v = text(c.value(r))
      return c.filter === 'select' ? v === f : v.toLowerCase().includes(f.toLowerCase())
    }))
    const col = sort && columns.find((c) => c.key === sort.key)
    if (sort && col?.value) {
      const get = col.value
      out = [...out].sort((a, b) => {
        const x = get(a); const y = get(b)
        const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : text(x).localeCompare(text(y), undefined, { numeric: true })
        return sort.dir === 'asc' ? cmp : -cmp
      })
    }
    return out
  }, [rows, columns, filters, sort])

  const filtering = Object.values(filters).some(Boolean)
  const span = columns.length + (expand ? 1 : 0)

  function toggleSort(key: string) {
    setSort((s) => (s?.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : null))
  }

  function toggleRow(key: string, row: T) {
    if (!open.has(key)) onExpand?.(row)
    setOpen((o) => { const n = new Set(o); if (n.has(key)) n.delete(key); else n.add(key); return n })
  }

  // A table wider or taller than its box scrolls inside it: make that box reachable by keyboard, but only then.
  const box = useRef<HTMLDivElement>(null)
  const [scrolls, setScrolls] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      setScrolls(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
      el.style.setProperty('--dt-box', `${el.clientWidth}px`) // an opened row's details are as wide as the box
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => ro.disconnect()
  }, [])

  return (
    <div className={`dt-wrap${tools ? '' : ' dt-whole'}${cards ? ' dt-cards' : ''}`}>
      {/* Every table has a visible name, so people know what they are looking at. */}
      <div className="dt-toolbar">
        <span className="dt-title">{label}</span>
        <span className="dt-count" role="status">{filtering ? `Showing ${shown.length} of ${rows.length}` : `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`}</span>
        {tools && filtering && <button type="button" className="btn small" onClick={() => setFilters({})}>Clear filters</button>}
        <span className="dt-spacer" />
      </div>
      <div className="dt-scroll" ref={box} {...(scrolls ? { tabIndex: 0, role: 'group', 'aria-label': `${label}, scrollable` } : {})}>
        <table className="dt" aria-label={label}>
          <thead>
            <tr>
              {expand && <th className="dt-expand-col"><span className="sr-only">Open</span></th>}
              {columns.map((c) => {
                const active = sort?.key === c.key
                return (
                  <th key={c.key} className={c.align === 'right' ? 'num' : undefined} style={c.width ? { width: c.width } : undefined}
                    aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                    {c.value ? (
                      <button type="button" className="dt-sort" onClick={() => toggleSort(c.key)}>
                        {c.header}<span className="dt-arrow" aria-hidden="true">{active ? (sort!.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
                      </button>
                    ) : c.header || <span className="sr-only">Actions</span>}
                  </th>
                )
              })}
            </tr>
            {tools && columns.some((c) => c.filter) && (
              <tr className="dt-filters">
                {expand && <td />}
                {columns.map((c) => (
                  <td key={c.key}>
                    {c.filter === 'text' && (
                      <input type="search" aria-label={`Filter ${c.header}`} placeholder="Filter…" value={filters[c.key] ?? ''}
                        onChange={(e) => setFilters((f) => ({ ...f, [c.key]: e.target.value }))} />
                    )}
                    {c.filter === 'select' && (
                      <Select size="sm" ariaLabel={`Filter ${c.header}`} value={filters[c.key] ?? ''}
                        onChange={(v) => setFilters((f) => ({ ...f, [c.key]: v }))}
                        options={[{ value: '', label: 'All' }, ...(options[c.key] ?? []).map((o) => ({ value: o, label: c.optionLabel ? c.optionLabel(o) : o }))]} />
                    )}
                  </td>
                ))}
              </tr>
            )}
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td className="dt-empty" colSpan={span}>
                <span className="dt-empty-body">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10" /></svg>
                  <span>{filtering ? 'No rows match these filters.' : empty ?? 'Nothing here yet.'}</span>
                  {filtering && <button type="button" className="btn small" onClick={() => setFilters({})}>Clear filters</button>}
                </span>
              </td></tr>
            )}
            {shown.map((r) => {
              const key = rowKey(r)
              const isOpen = open.has(key)
              return (
                <Fragment key={key}>
                  <tr className={isOpen ? 'dt-open' : undefined}>
                    {expand && (
                      <td className="dt-expand-col">
                        <button type="button" className="dt-toggle" aria-expanded={isOpen} aria-label={expandLabel ? expandLabel(r) : 'Show details'} onClick={() => toggleRow(key, r)}>
                          <span aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
                        </button>
                      </td>
                    )}
                    {columns.map((c) => <td key={c.key} data-label={c.header || undefined} className={c.align === 'right' ? 'num' : undefined}>{c.cell(r)}</td>)}
                  </tr>
                  {expand && isOpen && <tr className="dt-detail"><td colSpan={span}><div className="dt-detail-box">{expand(r)}</div></td></tr>}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      {footer?.(shown)}
    </div>
  )
}
