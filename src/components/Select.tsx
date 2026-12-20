import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

export type Option = { value: string; label: string }

type Props = {
  /** Names the control for screen readers (and tests) when it has no visible label. */
  ariaLabel?: string
  /** The id of a visible label, when there is one. */
  labelledBy?: string
  value: string
  options: Option[]
  onChange: (value: string) => void
  placeholder?: string
  size?: 'md' | 'sm'
  disabled?: boolean
}

/**
 * The app's dropdown: a button that opens a list styled like the rest of the app, in place of the
 * browser's own menu. Works with the keyboard (arrows, Home, End, Enter, Escape, type to jump) and
 * screen readers (combobox and listbox roles).
 */
export function Select({ ariaLabel, labelledBy, value, options, onChange, placeholder = 'Choose…', size = 'md', disabled }: Props) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  // The list is placed against the window, so a table that scrolls cannot clip it.
  const [place, setPlace] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const id = useId()
  const current = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    // Scrolling or resizing the page would leave the list behind, so it closes.
    const away = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    window.addEventListener('scroll', away, true)
    window.addEventListener('resize', away)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', away, true)
      window.removeEventListener('resize', away)
    }
  }, [open])

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active])

  function show() {
    const r = button.current?.getBoundingClientRect()
    if (r) {
      const up = window.innerHeight - r.bottom < 240 && r.top > window.innerHeight - r.bottom
      setPlace({ top: up ? r.top - 4 : r.bottom + 4, left: r.left, width: r.width, up })
    }
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }

  function choose(i: number) {
    const o = options[i]
    if (o) onChange(o.value)
    setOpen(false)
  }

  function key(e: KeyboardEvent) {
    if (disabled) return
    const last = options.length - 1
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); if (!open) show(); else setActive((a) => Math.min(last, a + 1)); break
      case 'ArrowUp': e.preventDefault(); if (!open) show(); else setActive((a) => Math.max(0, a - 1)); break
      case 'Home': if (open) { e.preventDefault(); setActive(0) } break
      case 'End': if (open) { e.preventDefault(); setActive(last) } break
      case 'Enter': case ' ': e.preventDefault(); if (open) choose(active); else show(); break
      case 'Escape': if (open) { e.preventDefault(); setOpen(false) } break
      case 'Tab': setOpen(false); break
      default:
        if (e.key.length === 1) {
          const i = options.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase()))
          if (i >= 0) { if (!open) show(); setActive(i) }
        }
    }
  }

  return (
    <div ref={root} className={`select select-${size}${open ? ' open' : ''}`}>
      <button ref={button} type="button" role="combobox" aria-label={ariaLabel} aria-labelledby={labelledBy} aria-haspopup="listbox"
        aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open ? `${id}-${active}` : undefined}
        className="select-button" disabled={disabled} onClick={() => (open ? setOpen(false) : show())} onKeyDown={key}>
        <span className={current ? 'select-value' : 'select-value placeholder'}>{current?.label ?? placeholder}</span>
        <svg className="select-arrow" width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
      </button>
      {open && (
        <ul ref={list} id={`${id}-list`} role="listbox" className="select-list" aria-label={ariaLabel} aria-labelledby={labelledBy}
          style={place ? { top: place.top, left: place.left, minWidth: place.width, transform: place.up ? 'translateY(-100%)' : undefined } : undefined}>
          {options.map((o, i) => (
            <li key={o.value} id={`${id}-${i}`} data-i={i} role="option" aria-selected={o.value === value}
              className={`select-option${i === active ? ' active' : ''}${o.value === value ? ' selected' : ''}`}
              onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(i)}>
              {o.label}
              {o.value === value && <svg width="12" height="10" viewBox="0 0 12 10" aria-hidden="true"><path d="M1 5l3.5 3.5L11 1" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
