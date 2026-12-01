import { useMemo } from 'react'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { AppUser } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

export function useUsers(): UseQueryResult<AppUser[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.users.all,
    queryFn: () => getAdapter().users.list(),
    enabled: ready,
    staleTime: 5 * 60_000,
  })
}

/** `id → AppUser` lookup (empty until loaded). */
export function useUserMap(): Map<string, AppUser> {
  const { data } = useUsers()
  return useMemo(() => new Map((data ?? []).map((u) => [u.name, u])), [data])
}

/** Display name for a user id (falls back to the id). */
export function useUserName(id: string | null | undefined): string {
  const map = useUserMap()
  if (!id) return ''
  return map.get(id)?.full_name ?? id
}
