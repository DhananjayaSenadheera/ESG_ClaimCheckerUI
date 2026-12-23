import { useCallback, useEffect, useState } from 'react'
import { api } from './client'

export type CompanySummary = { id: string; name: string; sector: string | null; country: string | null; reports: number }
export type ReportView = { id: string; title: string; year: number; pages: number; fileHash: string; uploadedAt: string }
export type CompanyDetail = { id: string; name: string; registryNumber: string | null; sector: string | null; country: string | null; reports: ReportView[] }

/** Fired after a company is added, so lists elsewhere (the sidebar) refresh. */
export const COMPANIES_CHANGED = 'cc:companies-changed'

export type Load<T> = { state: 'loading' } | { state: 'error'; error: string; status: number } | { state: 'ready'; data: T }

export function useLoad<T>(path: string, refreshOn?: string): [Load<T>, () => void] {
  const [load, setLoad] = useState<Load<T>>({ state: 'loading' })
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    // An empty path means "nothing to load yet" (for example before a company is picked).
    if (!path) return
    let live = true
    void api<T>(path).then((res) => {
      if (!live) return
      setLoad(res.ok ? { state: 'ready', data: res.data } : { state: 'error', error: res.error, status: res.status })
    })
    return () => { live = false }
  }, [path, tick])

  useEffect(() => {
    if (!refreshOn) return
    window.addEventListener(refreshOn, reload)
    return () => window.removeEventListener(refreshOn, reload)
  }, [refreshOn, reload])

  return [load, reload]
}

export const canEdit = (roles: string[]) => roles.includes('Admin') || roles.includes('Analyst')
