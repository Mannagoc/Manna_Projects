/**
 * Builds the `LatenessContext` the report builders need from the query layer:
 * Version entries and ToDo assignment history for the given tasks (read only
 * for editors — members cannot list Version / foreign ToDo rows, and the
 * builders tolerate the empty maps), plus whatever the page already fetched
 * (time entries, meetings, per-task comments, a reporting window, the day
 * basis). `useCommentsFor` fetches comments for a bounded set of tasks (the
 * project report) through the same cache keys as `useComments`.
 */
import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import type { Comment, Meeting, Task, TimeEntry, VersionEntry } from '@/domain/types'
import type { LatenessContext } from '@/domain/deadlines'
import { today as todayFn } from '@/domain/dates'
import { getAdapter } from '@/api'
import { keys } from '@/queries/keys'
import { useAssignmentHistory, useVersionsFor } from '@/queries/useVersions'
import { useCanEdit, useSessionReady } from '@/store/session'

const EMPTY_VERSIONS: Record<string, VersionEntry[]> = {}
const EMPTY_COMMENTS: Record<string, Comment[]> = {}
const EMPTY_HISTORY: Record<string, string[]> = {}
const EMPTY_TIME: TimeEntry[] = []
const EMPTY_MEETINGS: Meeting[] = []
const EMPTY_NAMES: string[] = []

export interface LatenessSources {
  timeEntries?: TimeEntry[]
  meetings?: Meeting[]
  comments?: Record<string, Comment[]>
  /** Reporting window (`YYYY-MM-DD`, inclusive) for completions and hours. */
  from?: string
  to?: string
  /** Count working days instead of calendar days. */
  business?: boolean
}

export interface LatenessContextResult {
  ctx: LatenessContext
  /** Deadline history / assignment history still loading. */
  loading: boolean
  /** Whether Version entries (deadline history) are being read at all (editors only). */
  historyEnabled: boolean
}

/** `LatenessContext` for `tasks` — versions + assignment history from the adapter, the rest from `sources`. */
export function useLatenessContext(tasks: Task[] | undefined, sources: LatenessSources = {}): LatenessContextResult {
  const canEdit = useCanEdit()
  const names = useMemo(() => (tasks ?? []).map((t) => t.name), [tasks])
  const versionsQ = useVersionsFor(names, { enabled: canEdit })
  const historyQ = useAssignmentHistory(names, { enabled: canEdit })
  const today = todayFn()
  const { timeEntries, meetings, comments, from, to, business } = sources
  const versions = versionsQ.data
  const history = historyQ.data
  const ctx = useMemo<LatenessContext>(
    () => ({
      today,
      versions: versions ?? EMPTY_VERSIONS,
      comments: comments ?? EMPTY_COMMENTS,
      assignmentHistory: history ?? EMPTY_HISTORY,
      timeEntries: timeEntries ?? EMPTY_TIME,
      meetings: meetings ?? EMPTY_MEETINGS,
      business: business ?? false,
      from,
      to,
    }),
    [today, versions, history, comments, timeEntries, meetings, business, from, to],
  )
  const loading = canEdit && names.length > 0 && (versionsQ.isLoading || historyQ.isLoading)
  return { ctx, loading, historyEnabled: canEdit }
}

/** Above this many tasks the project report skips per-task comments (one request per task). */
export const COMMENTS_FETCH_LIMIT = 60

interface CombinedComments {
  lists: Array<Comment[] | undefined>
  loading: boolean
}

function combineComments(results: Array<{ data: Comment[] | undefined; isLoading: boolean }>): CombinedComments {
  return { lists: results.map((r) => r.data), loading: results.some((r) => r.isLoading) }
}

export interface CommentsForResult {
  data: Record<string, Comment[]>
  loading: boolean
  /** True when the task list was too long and nothing was fetched. */
  skipped: boolean
}

/** Comments for each task in `names` (bounded by `COMMENTS_FETCH_LIMIT`), keyed by task name. */
export function useCommentsFor(names: string[], opts: { enabled?: boolean } = {}): CommentsForResult {
  const ready = useSessionReady()
  const skipped = names.length > COMMENTS_FETCH_LIMIT
  const enabled = ready && !skipped && (opts.enabled ?? true)
  const list = skipped ? EMPTY_NAMES : names
  const { lists, loading } = useQueries({
    queries: list.map((n) => ({
      queryKey: keys.comments.list(n),
      queryFn: () => getAdapter().comments.list(n),
      enabled,
      staleTime: 60_000,
    })),
    combine: combineComments,
  })
  const data = useMemo(() => {
    const out: Record<string, Comment[]> = {}
    list.forEach((n, i) => {
      const c = lists[i]
      if (c) out[n] = c
    })
    return out
  }, [list, lists])
  return { data, loading: enabled && loading, skipped }
}
