import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { Project, ProjectQuery, Space } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

const EMPTY: ProjectQuery = {}

export function useProjects(query: ProjectQuery = EMPTY, opts: { enabled?: boolean } = {}): UseQueryResult<Project[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.projects.list(query),
    queryFn: () => getAdapter().projects.list(query),
    enabled: ready && (opts.enabled ?? true),
  })
}

export function useProject(name: string | null | undefined): UseQueryResult<Project> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.projects.detail(name ?? ''),
    queryFn: () => getAdapter().projects.get(name ?? ''),
    enabled: ready && !!name,
  })
}

/** Project Types. */
export function useSpaces(): UseQueryResult<Space[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.spaces.all,
    queryFn: () => getAdapter().spaces.list(),
    enabled: ready,
    staleTime: 5 * 60_000,
  })
}
