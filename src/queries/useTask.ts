import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { TaskDetail } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

/** Task detail (task + comments + versions + assignments + attachments + permissions + tags + time). */
export function useTask(name: string | null | undefined): UseQueryResult<TaskDetail> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.tasks.detail(name ?? ''),
    queryFn: () => getAdapter().tasks.get(name ?? ''),
    enabled: ready && !!name,
    staleTime: 10_000,
  })
}
