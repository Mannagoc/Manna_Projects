import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { SearchHit } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

/** Command-palette search; runs from 2 characters. */
export function useSearch(text: string): UseQueryResult<SearchHit[]> {
  const ready = useSessionReady()
  const q = text.trim()
  return useQuery({
    queryKey: keys.search(q),
    queryFn: () => getAdapter().search(q),
    enabled: ready && q.length >= 2,
    staleTime: 10_000,
    placeholderData: keepPreviousData,
  })
}
