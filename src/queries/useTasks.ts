import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { Task, TaskQuery } from '@/domain/types'
import { getAdapter } from '@/api'
import { useSessionReady } from '@/store/session'
import { keys } from './keys'

export interface UseTasksOptions {
  enabled?: boolean
  /** Poll interval in ms (e.g. the meeting page). */
  refetchInterval?: number | false
}

const EMPTY_QUERY: TaskQuery = {}

/** Task list for a query; keeps the previous data while the query changes. */
export function useTasks(query: TaskQuery = EMPTY_QUERY, opts: UseTasksOptions = {}): UseQueryResult<Task[]> {
  const ready = useSessionReady()
  return useQuery({
    queryKey: keys.tasks.list(query),
    queryFn: () => getAdapter().tasks.list(query),
    enabled: ready && (opts.enabled ?? true),
    placeholderData: keepPreviousData,
    refetchInterval: opts.refetchInterval ?? false,
  })
}

/** All open tasks across projects (Everything / Home / Dashboard). */
export function useAllTasks(includeClosed = false, opts: UseTasksOptions = {}): UseQueryResult<Task[]> {
  return useTasks({ includeClosed }, opts)
}

/** Tasks of one project (closed included; the view state decides what to show). */
export function useProjectTasks(project: string | null | undefined, opts: UseTasksOptions = {}): UseQueryResult<Task[]> {
  return useTasks({ project: project ?? '', includeClosed: true }, { ...opts, enabled: !!project && (opts.enabled ?? true) })
}

/** Tasks assigned to a user (closed included). */
export function useAssignedTasks(user: string | null | undefined, opts: UseTasksOptions = {}): UseQueryResult<Task[]> {
  return useTasks({ assignee: user ?? '', includeClosed: true }, { ...opts, enabled: !!user && (opts.enabled ?? true) })
}
