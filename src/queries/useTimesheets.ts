import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { TimeEntry, TimeQuery } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

const EMPTY: TimeQuery = {}

export function useTimeEntries(query: TimeQuery = EMPTY, opts: { enabled?: boolean } = {}): UseQueryResult<TimeEntry[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.time.list(query),
    queryFn: () => getAdapter().time.list(query),
    enabled: ready && (opts.enabled ?? true),
  })
}

/** Sum of hours for a task (docstatus 0 and 1). */
export function useTrackedHours(task: string | null | undefined): number {
  const { data } = useTimeEntries({ task: task ?? '' }, { enabled: !!task })
  return (data ?? []).reduce((s, e) => s + (e.hours || 0), 0)
}
