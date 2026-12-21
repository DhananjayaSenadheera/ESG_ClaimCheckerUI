import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

/** Every keyboard shortcut, as shown in the help panel. */
export const SHORTCUTS: { keys: string[]; what: string }[] = [
  { keys: ['g', 'h'], what: 'Go to the dashboard' },
  { keys: ['g', 'c'], what: 'Go to checks' },
  { keys: ['g', 'o'], what: 'Go to companies' },
  { keys: ['g', 'm'], what: 'Go to compare' },
  { keys: ['g', 's'], what: 'Go to sign-off' },
  { keys: ['/'], what: 'Search the first table on the page' },
  { keys: ['n'], what: 'Check page: next claim to fix' },
  { keys: ['p'], what: 'Check page: previous claim to fix' },
  { keys: ['+', '−'], what: 'Report pane: zoom in and out (when the page has focus)' },
  { keys: ['←', '→'], what: 'Report pane: previous and next page (when the page has focus)' },
  { keys: ['?'], what: 'Show this list' },
]

const GO: Record<string, string> = { h: '/', c: '/checks', o: '/companies', m: '/compare', s: '/sign-off' }

/** True while someone is typing, so shortcuts never steal letters from a field. */
export const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
}

/** App-wide keyboard shortcuts and their help panel (press ?). */
export function Shortcuts() {
  const navigate = useNavigate()
  const dialog = useRef<HTMLDialogElement>(null)
  const [pendingG, setPendingG] = useState(false)

  useEffect(() => {
    let timer: number | undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return
      if (pendingG) {
        setPendingG(false)
        const to = GO[e.key]
        if (to) { e.preventDefault(); void navigate(to) }
        return
      }
      if (e.key === 'g') { setPendingG(true); timer = window.setTimeout(() => setPendingG(false), 1200); return }
      if (e.key === '?') { e.preventDefault(); const d = dialog.current; if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '') } return }
      if (e.key === '/') {
        const field = document.querySelector<HTMLInputElement>('.content .dt-filters input')
        if (field) { e.preventDefault(); field.focus() }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); window.clearTimeout(timer) }
  }, [pendingG, navigate])

  const close = () => { const d = dialog.current; if (!d) return; if (typeof d.close === 'function') d.close(); else d.removeAttribute('open') }
  return (
    <dialog ref={dialog} className="shortcuts" aria-labelledby="shortcuts-title" onClick={(e) => { if (e.target === dialog.current) close() }}>
      <div className="shortcuts-head">
        <h2 id="shortcuts-title">Keyboard shortcuts</h2>
        <button type="button" className="btn small icon" aria-label="Close" onClick={close}>×</button>
      </div>
      <table className="shortcuts-table">
        <tbody>
          {SHORTCUTS.map((s) => (
            <tr key={s.what}><td>{s.keys.map((k, i) => <span key={i}>{i > 0 && <span className="then"> then </span>}<kbd>{k}</kbd></span>)}</td><td>{s.what}</td></tr>
          ))}
        </tbody>
      </table>
      {pendingG && <p className="sr-only" role="status">g pressed: press a letter to go to a page</p>}
    </dialog>
  )
}
