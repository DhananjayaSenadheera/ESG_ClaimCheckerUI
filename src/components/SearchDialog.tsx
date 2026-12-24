import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api/client'
import { stateLabel, type CheckListItem } from '../api/checks'
import type { CompanySummary } from '../api/companies'
import { NAV } from './nav'
import { OPEN_SEARCH } from './shortcutKeys'

type Hit = { key: string; group: 'Pages' | 'Companies' | 'Checks'; label: string; hint?: string; to: string }
const MAX_PER_GROUP = 6

/** "Search or go to": finds pages, companies and checks by name. Opens with Cmd+K or Ctrl+K, or the sidebar button. */
export function SearchDialog() {
  const navigate = useNavigate()
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [companies, setCompanies] = useState<CompanySummary[]>([])
  const [checks, setChecks] = useState<CheckListItem[]>([])
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const show = () => { setQuery(''); setActive(0); setOpen(true) }
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); show() }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_SEARCH, show)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener(OPEN_SEARCH, show) }
  }, [])

  // Fresh lists each time it opens, so a check started a minute ago can be found.
  useEffect(() => {
    if (!open) return
    const d = dialog.current
    if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '') }
    let live = true
    void Promise.all([api<CompanySummary[]>('/api/v1/companies'), api<CheckListItem[]>('/api/v1/checks')]).then(([c, k]) => {
      if (!live) return
      if (c.ok) setCompanies(c.data)
      if (k.ok) setChecks(k.data)
      setFailed(!c.ok || !k.ok)
      setLoaded(true)
    })
    return () => { live = false }
  }, [open])

  const hits = useMemo<Hit[]>(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const all: Hit[] = [
      ...NAV.map((n) => ({ key: `p${n.to}`, group: 'Pages' as const, label: n.label, to: n.to })),
      ...companies.map((c) => ({ key: `c${c.id}`, group: 'Companies' as const, label: c.name, hint: c.sector ?? undefined, to: `/companies/${c.id}` })),
      ...checks.map((c) => ({
        key: `k${c.checkId}`, group: 'Checks' as const, label: `${c.company}: ${c.report} (${c.year})`,
        hint: `${stateLabel(c.state)} · ${new Date(c.startedAt).toLocaleString()}`, to: `/checks/${c.checkId}`,
      })),
    ]
    const found = all.filter((h) => { const t = `${h.label} ${h.hint ?? ''}`.toLowerCase(); return words.every((w) => t.includes(w)) })
    const seen: Record<string, number> = {}
    return found.filter((h) => h.group === 'Pages' || (seen[h.group] = (seen[h.group] ?? 0) + 1) <= MAX_PER_GROUP)
  }, [query, companies, checks])

  const at = Math.min(active, Math.max(hits.length - 1, 0))
  useEffect(() => { document.getElementById(`${id}-${at}`)?.scrollIntoView?.({ block: 'nearest' }) }, [at, id])

  const close = () => { const d = dialog.current; if (d && typeof d.close === 'function') d.close(); else d?.removeAttribute('open'); setOpen(false) }
  const go = (h: Hit | undefined) => { if (!h) return; close(); void navigate(h.to) }

  return (
    <dialog ref={dialog} className="search-dialog" aria-label="Search or go to" onClose={() => setOpen(false)}
      onClick={(e) => { if (e.target === dialog.current) close() }}>
      {open && (
        <>
          <input className="search-input" autoFocus role="combobox" aria-label="Search pages, companies and checks" aria-expanded="true" aria-autocomplete="list"
            aria-controls={`${id}-list`} aria-activedescendant={hits.length > 0 ? `${id}-${at}` : undefined}
            placeholder="Search pages, companies and checks" value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive(hits.length === 0 ? 0 : (at + 1) % hits.length) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(hits.length === 0 ? 0 : (at - 1 + hits.length) % hits.length) }
              else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); go(hits[at]) }
            }} />
          <ul id={`${id}-list`} className="search-results" role="listbox" aria-label="Results">
            {hits.map((h, i) => (
              <li key={h.key} id={`${id}-${i}`} role="option" aria-selected={i === at} className={i === at ? 'search-hit active' : 'search-hit'}
                onMouseMove={() => { if (i !== at) setActive(i) }} onClick={() => go(h)}>
                <span className="search-label">{h.label}</span>
                {h.hint && <span className="form-hint">{h.hint}</span>}
                <span className="search-group">{h.group === 'Pages' ? 'Page' : h.group === 'Companies' ? 'Company' : 'Check'}</span>
              </li>
            ))}
          </ul>
          <p className="search-note form-hint" role="status">
            {failed ? 'Some results could not be loaded.' : !loaded ? 'Loading companies and checks…' : hits.length === 0 ? 'Nothing matches those words.' : ''}
          </p>
        </>
      )}
    </dialog>
  )
}
