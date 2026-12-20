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

export function useApiHealth(): ApiHealth {
  const [health, setHealth] = useState<ApiHealth>('checking')
  useEffect(() => {
    let live = true
    fetchApiHealth().then((h) => { if (live) setHealth(h) })
    return () => { live = false }
  }, [])
  return health
}
