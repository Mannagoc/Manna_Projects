/**
 * Session store: who is signed in, in which mode (mock | erpnext), and the
 * client-side permission gates (`useCanEdit`, `useIsAdmin`).
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AdapterMode, SessionUser } from '@/domain/types'
import { errorMessage, getAdapterFor, getMockAdapter, setAdapterMode } from '@/api'
import { DEMO_PM_EMAIL } from '@/api/mock/seed'
import { jsonStorage } from './storage'

export type SessionStatus = 'idle' | 'authenticating' | 'ready' | 'signedOut'

export interface SessionState {
  user: SessionUser | null
  mode: AdapterMode
  status: SessionStatus
  error: string | null
  /** Sign in against the chosen backend. Throws on failure (also stored in `error`). */
  signIn(email: string, password: string, mode: AdapterMode): Promise<SessionUser>
  /** "Explore demo": sign in to the mock workspace as the PM (or any seeded user). */
  signInDemo(email?: string): Promise<SessionUser>
  /** Demo user switcher (mock mode only). */
  switchDemoUser(email: string): Promise<SessionUser>
  signOut(): Promise<void>
  /** Restore the persisted session (call once on app start). */
  restore(): Promise<SessionUser | null>
  setUser(user: SessionUser | null): void
  setMode(mode: AdapterMode): void
}

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      user: null,
      mode: 'mock',
      status: 'idle',
      error: null,

      async signIn(email, password, mode) {
        set({ status: 'authenticating', error: null })
        try {
          const user = await getAdapterFor(mode).auth.login(email.trim(), password)
          setAdapterMode(mode)
          set({ user, mode, status: 'ready', error: null })
          return user
        } catch (e) {
          set({ user: null, status: 'signedOut', error: errorMessage(e, 'Sign-in failed') })
          throw e
        }
      },

      async signInDemo(email = DEMO_PM_EMAIL) {
        set({ status: 'authenticating', error: null })
        try {
          const user = await getMockAdapter().auth.loginAs(email)
          setAdapterMode('mock')
          set({ user, mode: 'mock', status: 'ready', error: null })
          return user
        } catch (e) {
          set({ user: null, status: 'signedOut', error: errorMessage(e, 'Demo sign-in failed') })
          throw e
        }
      },

      async switchDemoUser(email) {
        if (get().mode !== 'mock') throw new Error('The user switcher is only available in demo mode')
        const user = await getMockAdapter().auth.loginAs(email)
        set({ user, status: 'ready', error: null })
        return user
      },

      async signOut() {
        const { mode } = get()
        try {
          await getAdapterFor(mode).auth.logout()
        } catch {
          /* the local session is cleared regardless */
        }
        set({ user: null, status: 'signedOut', error: null })
      },

      async restore() {
        const { mode } = get()
        setAdapterMode(mode)
        set({ status: 'authenticating' })
        try {
          const user = await getAdapterFor(mode).auth.restore()
          if (user) {
            set({ user, status: 'ready', error: null })
            return user
          }
          set({ user: null, status: 'signedOut' })
          return null
        } catch (e) {
          set({ user: null, status: 'signedOut', error: errorMessage(e, 'Could not restore the session') })
          return null
        }
      },

      setUser(user) {
        set({ user, status: user ? 'ready' : 'signedOut' })
      },

      setMode(mode) {
        setAdapterMode(mode)
        set({ mode })
      },
    }),
    {
      name: 'manna-projects.session',
      storage: jsonStorage(),
      partialize: (s) => ({ user: s.user, mode: s.mode }),
      onRehydrateStorage: () => (state) => {
        if (state) setAdapterMode(state.mode)
      },
    },
  ),
)

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------

/** `roles ∩ {Projects Manager, System Manager, Administrator} ≠ ∅` */
export const useCanEdit = (): boolean => useSession((s) => s.user?.canEdit ?? false)
/** `System Manager` or `Administrator`. */
export const useIsAdmin = (): boolean => useSession((s) => s.user?.isAdmin ?? false)
export const useCurrentUser = (): SessionUser | null => useSession((s) => s.user)
export const useCurrentUserId = (): string | null => useSession((s) => s.user?.name ?? null)
export const useSessionReady = (): boolean => useSession((s) => s.status === 'ready')
export const useIsDemo = (): boolean => useSession((s) => s.mode === 'mock')

/** Non-hook access for mutation guards. */
export function canEditNow(): boolean {
  return useSession.getState().user?.canEdit ?? false
}

export function currentUserId(): string | null {
  return useSession.getState().user?.name ?? null
}
