/** Every keyboard shortcut, as shown in the help panel. */
export const SHORTCUTS: { keys: string[]; what: string }[] = [
  { keys: ['⌘ K', 'Ctrl K'], what: 'Search pages, companies and checks' },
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

/** Fired to open the search box from anywhere. */
export const OPEN_SEARCH = 'cc:open-search'

export const GO: Record<string, string> = { h: '/', c: '/checks', o: '/companies', m: '/compare', s: '/sign-off' }

/** True while someone is typing, so shortcuts never steal letters from a field. */
export const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
}

