/**
 * Global providers (ARCHITECTURE §8): TanStack Query, tooltips, the confirm
 * dialog, toasts, the theme effect and the one-time session restore.
 *
 * Mounted once by `App`; everything below the router can rely on these.
 */
import { useEffect, type ReactNode } from 'react'
import { ConfirmProvider, Toaster, TooltipProvider } from '@/components/ui'
import { QueryProvider } from '@/queries/provider'
import { useSession } from '@/store/session'
import { initTheme } from '@/store/ui'
import { loadViewStateFromServer } from '@/store/viewState'

function SessionBootstrap() {
  useEffect(() => {
    // Restore the persisted session exactly once (StrictMode runs effects twice;
    // the status check keeps the second run a no-op).
    if (useSession.getState().status === 'idle') void useSession.getState().restore()
    // Pull the per-user view settings whenever a session becomes ready.
    const unsub = useSession.subscribe((s, prev) => {
      if (s.status === 'ready' && (prev.status !== 'ready' || s.user?.name !== prev.user?.name)) void loadViewStateFromServer()
    })
    return unsub
  }, [])
  return null
}

function ThemeBootstrap() {
  useEffect(() => initTheme(), [])
  return null
}

export interface ProvidersProps {
  children: ReactNode
}

export function Providers({ children }: ProvidersProps) {
  return (
    <QueryProvider>
      <TooltipProvider>
        <ConfirmProvider>
          <ThemeBootstrap />
          <SessionBootstrap />
          {children}
          <Toaster />
        </ConfirmProvider>
      </TooltipProvider>
    </QueryProvider>
  )
}
