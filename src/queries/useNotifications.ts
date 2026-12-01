import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { AppNotification } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

export function useNotifications(opts: { refetchInterval?: number | false } = {}): UseQueryResult<AppNotification[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.notifications.all,
    queryFn: () => getAdapter().notifications.list(),
    enabled: ready,
    refetchInterval: opts.refetchInterval ?? 60_000,
  })
}

export function useUnreadCount(): number {
  const { data } = useNotifications()
  return (data ?? []).filter((n) => !n.read).length
}
