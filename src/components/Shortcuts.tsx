import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { GO, SHORTCUTS, typing } from './shortcutKeys'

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
            <tr key={s.what}><td>{s.keys.map((k, i) => <span key={i}>{i > 0 && <span className="then">{s.keys[0] === 'g' ? ' then ' : ' / '}</span>}<kbd>{k}</kbd></span>)}</td><td>{s.what}</td></tr>
          ))}
        </tbody>
      </table>
      {pendingG && <p className="sr-only" role="status">g pressed: press a letter to go to a page</p>}
    </dialog>
  )
}
