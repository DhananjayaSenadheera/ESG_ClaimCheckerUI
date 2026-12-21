import { useEffect, useRef, useState } from 'react'
import { saveTheme, savedTheme, watchSystemTheme, type ThemeChoice } from '../theme'

const CHOICES: { value: ThemeChoice; label: string; d: string }[] = [
  { value: 'light', label: 'Light', d: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z' },
  { value: 'dark', label: 'Dark', d: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z' },
  { value: 'system', label: 'System', d: 'M3 5h18v11H3zM8 20h8M12 16v4' },
]

/** Light, dark or the computer's setting: three small buttons in the top bar. */
export function ThemeSwitch() {
  const [choice, setChoice] = useState<ThemeChoice>(savedTheme)
  const current = useRef(choice)
  useEffect(() => { current.current = choice }, [choice])
  useEffect(() => watchSystemTheme(() => current.current), [])
  return (
    <div className="theme-switch" role="group" aria-label="Theme">
      {CHOICES.map((c) => (
        <button key={c.value} type="button" className={choice === c.value ? 'on' : ''} aria-pressed={choice === c.value} title={`${c.label} theme`}
          onClick={() => { setChoice(c.value); saveTheme(c.value) }}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={c.d} /></svg>
          <span>{c.label}</span>
        </button>
      ))}
    </div>
  )
}
