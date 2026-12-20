import { createContext, useContext } from 'react'

export type Me = { email: string; roles: string[] }

export type Session =
  | { state: 'loading' }
  | { state: 'signed-out' }
  | { state: 'unavailable'; error: string }
  | { state: 'signed-in'; me: Me }

export type SessionApi = { session: Session; refresh: () => Promise<void>; signOut: () => Promise<void> }

export const SessionContext = createContext<SessionApi | null>(null)

export function useSession(): SessionApi {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession needs a SessionProvider')
  return ctx
}
