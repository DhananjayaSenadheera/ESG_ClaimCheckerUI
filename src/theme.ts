/** Light, dark, or follow the computer's setting. Kept in this browser. */
export type ThemeChoice = 'light' | 'dark' | 'system'

const KEY = 'ecc-theme'

export const savedTheme = (): ThemeChoice => {
  const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' ? v : 'system'
}

const prefersDark = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches

/** Puts the theme on the page: <html data-theme="light|dark">. */
export function applyTheme(choice: ThemeChoice) {
  const theme = choice === 'system' ? (prefersDark() ? 'dark' : 'light') : choice
  document.documentElement.dataset.theme = theme
}

export function saveTheme(choice: ThemeChoice) {
  if (choice === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, choice)
  applyTheme(choice)
}

/** Follows the computer's setting while the choice is "system". */
export function watchSystemTheme(get: () => ThemeChoice): () => void {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
  if (!mq) return () => undefined
  const on = () => { if (get() === 'system') applyTheme('system') }
  mq.addEventListener('change', on)
  return () => mq.removeEventListener('change', on)
}
