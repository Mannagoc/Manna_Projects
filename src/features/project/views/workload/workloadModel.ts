/**
 * Workload view model — pure helpers (no React) for `WorkloadView`: the row
 * order (project members, then other assignees, then the unassigned bucket),
 * the two-week window and capacity bounds. The hour maths lives in
 * `domain/workload.ts`. Unit-tested in `__tests__/workloadModel.test.ts`.
 */
import type { Task } from '@/domain/types'
import { DEFAULT_CAPACITY_HOURS, WORKLOAD_WINDOW_DAYS } from '@/domain/constants'
import { addDays, startOfWeek } from '@/domain/dates'
import { isClosedStatus } from '@/domain/constants'
import { UNASSIGNED_USER } from '@/domain/workload'

export const MIN_CAPACITY = 1
export const MAX_CAPACITY = 24

/** localStorage key of the per-scope daily capacity. */
export function capacityStorageKey(scope: string): string {
  return `manna-projects.workload.capacity.${scope}`
}

export function clampCapacity(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_CAPACITY_HOURS
  return Math.min(MAX_CAPACITY, Math.max(MIN_CAPACITY, Math.round(n * 2) / 2))
}

export interface WorkloadWindow {
  from: string
  to: string
}

/** Two weeks from the Monday of the week containing `anchor`. */
export function windowFrom(anchor: string): WorkloadWindow {
  const from = startOfWeek(anchor)
  return { from, to: addDays(from, WORKLOAD_WINDOW_DAYS - 1) }
}

/**
 * Row order: project members (in project order), then every other assignee
 * of an open task sorted by display name, then `UNASSIGNED_USER` when any
 * open task has no assignee. Members with no work still get a row.
 */
export function workloadUsers(tasks: Task[], memberIds: readonly string[], nameOf: (id: string) => string = (id) => id): string[] {
  const out: string[] = [...new Set(memberIds)]
  const others = new Set<string>()
  let unassigned = false
  for (const t of tasks) {
    if (isClosedStatus(t.status)) continue
    if (t.assignees.length === 0) unassigned = true
    for (const a of t.assignees) if (!out.includes(a)) others.add(a)
  }
  out.push(...[...others].sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base' })))
  if (unassigned) out.push(UNASSIGNED_USER)
  return out
}
