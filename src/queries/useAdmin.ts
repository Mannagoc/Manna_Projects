import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { Diagnostics, PermRow, UserPerm } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

export function useDiagnostics(opts: { enabled?: boolean } = {}): UseQueryResult<Diagnostics> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.admin.diagnostics,
    queryFn: () => getAdapter().admin.diagnostics(),
    enabled: ready && (opts.enabled ?? true),
    staleTime: 0,
  })
}

export function usePermissions(doctype: string, opts: { enabled?: boolean } = {}): UseQueryResult<PermRow[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.admin.permissions(doctype),
    queryFn: () => getAdapter().admin.permissions(doctype),
    enabled: ready && !!doctype && (opts.enabled ?? true),
    staleTime: 0,
  })
}

export function useUserPermissions(user?: string, opts: { enabled?: boolean } = {}): UseQueryResult<UserPerm[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.admin.userPermissions(user),
    queryFn: () => getAdapter().admin.userPermissions(user),
    enabled: ready && (opts.enabled ?? true),
    staleTime: 0,
  })
}

export function useSetting<T>(key: string, opts: { enabled?: boolean } = {}): UseQueryResult<T | null> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.settings(key),
    queryFn: () => getAdapter().settings.get<T>(key),
    enabled: ready && (opts.enabled ?? true),
  })
}
