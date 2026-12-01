import { useEffect, useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { onAdapterModeChange } from '@/api'
import { useSession } from '@/store/session'
import { makeQueryClient } from './client'

export interface QueryProviderProps {
  children: ReactNode
  /** Inject a client (tests). */
  client?: QueryClient
}

/**
 * TanStack Query provider. The cache is cleared whenever the adapter mode or
 * the signed-in user changes, so no data leaks between workspaces/users.
 */
export function QueryProvider({ children, client }: QueryProviderProps) {
  const [qc] = useState(() => client ?? makeQueryClient())
  useEffect(() => {
    const offMode = onAdapterModeChange(() => qc.clear())
    const offUser = useSession.subscribe((s, prev) => {
      if (s.user?.name !== prev.user?.name) qc.clear()
    })
    return () => {
      offMode()
      offUser()
    }
  }, [qc])
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}
