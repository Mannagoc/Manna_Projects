import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { VersionEntry } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

export function useVersions(name: string | null | undefined): UseQueryResult<VersionEntry[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.tasks.versions(name ?? ''),
    queryFn: () => getAdapter().tasks.versions(name ?? ''),
    enabled: ready && !!name,
  })
}

/** Batch versions for reports (PM). */
export function useVersionsFor(names: string[], opts: { enabled?: boolean } = {}): UseQueryResult<Record<string, VersionEntry[]>> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.tasks.versionsFor(names),
    queryFn: () => getAdapter().tasks.versionsFor(names),
    enabled: ready && names.length > 0 && (opts.enabled ?? true),
    staleTime: 60_000,
  })
}

/** ToDo-based historical assignees (best effort). */
export function useAssignmentHistory(names: string[], opts: { enabled?: boolean } = {}): UseQueryResult<Record<string, string[]>> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.tasks.history(names),
    queryFn: () => getAdapter().tasks.assignmentHistory(names),
    enabled: ready && names.length > 0 && (opts.enabled ?? true),
    staleTime: 60_000,
  })
}
