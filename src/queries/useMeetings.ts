import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { Meeting, MeetingQuery } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

export function useMeetings(query: MeetingQuery, opts: { enabled?: boolean } = {}): UseQueryResult<Meeting[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.meetings.list(query),
    queryFn: () => getAdapter().meetings.list(query),
    enabled: ready && (opts.enabled ?? true),
  })
}

export function useMeeting(id: string | null | undefined): UseQueryResult<Meeting> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.meetings.detail(id ?? ''),
    queryFn: () => getAdapter().meetings.get(id ?? ''),
    enabled: ready && !!id,
  })
}
