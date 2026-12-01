import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { Comment } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

export function useComments(task: string | null | undefined): UseQueryResult<Comment[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.comments.list(task ?? ''),
    queryFn: () => getAdapter().comments.list(task ?? ''),
    enabled: ready && !!task,
    staleTime: 10_000,
  })
}

export function useTags(): UseQueryResult<string[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.tags.all,
    queryFn: () => getAdapter().tags.list(),
    enabled: ready,
    staleTime: 60_000,
  })
}

export function useFollow(task: string | null | undefined): UseQueryResult<boolean> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.follow(task ?? ''),
    queryFn: () => getAdapter().follow.is(task ?? ''),
    enabled: ready && !!task,
  })
}
