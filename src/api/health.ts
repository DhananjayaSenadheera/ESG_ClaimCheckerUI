import { useEffect, useState } from 'react'

export type ApiHealth = 'checking' | 'ok' | 'down'

/** Asks the API's /health endpoint once. Any network error or non-200 answer counts as down. */
export async function fetchApiHealth(fetchImpl: typeof fetch = fetch): Promise<Exclude<ApiHealth, 'checking'>> {
  try {
    const res = await fetchImpl('/health', { headers: { Accept: 'text/plain' } })
    if (!res.ok) return 'down'
    return (await res.text()).trim() === 'Healthy' ? 'ok' : 'down'
  } catch {
    return 'down'
  }
}

/** How often the status is re-checked, so it never shows a stale answer for long. */
export const HEALTH_RECHECK_MS = 15_000

export function useApiHealth(): ApiHealth {
  const [health, setHealth] = useState<ApiHealth>('checking')
  useEffect(() => {
    let live = true
    const check = () => { fetchApiHealth().then((h) => { if (live) setHealth(h) }) }
    check()
    const timer = setInterval(check, HEALTH_RECHECK_MS)
    return () => { live = false; clearInterval(timer) }
  }, [])
  return health
}
