import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '../api/client'
import { forgetPicture } from '../pages/labelPicture'
import { SessionContext, type Me, type Session } from './session'

async function loadSession(): Promise<Session> {
  const res = await api<Me>('/api/v1/me')
  if (res.ok) return { state: 'signed-in', me: res.data }
  if (res.status === 401) return { state: 'signed-out' }
  return { state: 'unavailable', error: res.error }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ state: 'loading' })

  const refresh = useCallback(async () => { setSession(await loadSession()) }, [])

  const signOut = useCallback(async () => {
    await api('/api/v1/auth/sign-out', { method: 'POST' })
    setSession({ state: 'signed-out' })
  }, [])

  useEffect(() => {
    let live = true
    void loadSession().then((s) => { if (live) setSession(s) })
    return () => { live = false }
  }, [])

  // The next person in this tab must not see the last one's label picture.
  const who = session.state === 'signed-in' ? session.me.email : null
  useEffect(() => () => forgetPicture(), [who])

  const value = useMemo(() => ({ session, refresh, signOut }), [session, refresh, signOut])
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
