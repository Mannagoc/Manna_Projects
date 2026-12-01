/**
 * Workload: hours of estimates per user per day.
 *
 * A task's `expected_time` is spread evenly across the working days between
 * `exp_start_date` and `exp_end_date` (inclusive); with only a due date it all
 * lands on the due day. Tasks without any date are "unscheduled".
 */
import type { Task } from './types'
import { DEFAULT_CAPACITY_HOURS, isClosedStatus } from './constants'
import { dateOnly, eachDay, isWeekend } from './dates'

export type CapacityStatus = 'free' | 'under' | 'at' | 'over'

export interface WorkloadOptions {
  capacity?: number
  /** Spread estimates over weekends too (default false). */
  includeWeekends?: boolean
  /** Scale estimates by remaining progress (`expected_time × (1 − progress/100)`). */
  remaining?: boolean
  /** Include Completed/Cancelled tasks (default false). */
  includeClosed?: boolean
}

export interface TaskShare {
  name: string
  hours: number
}

export interface WorkloadCell {
  date: string
  hours: number
  tasks: TaskShare[]
  capacity: number
  status: CapacityStatus
  weekend: boolean
}

export interface WorkloadRow {
  user: string
  cells: WorkloadCell[]
  totalHours: number
  overDays: number
}

export interface WorkloadMatrix {
  days: string[]
  rows: WorkloadRow[]
  /** Dated tasks nobody is assigned to. */
  unassigned: WorkloadRow
  /** Tasks (in scope) with neither start nor due date. */
  unscheduled: Task[]
  capacity: number
}

export function capacityStatus(hours: number, capacity: number = DEFAULT_CAPACITY_HOURS): CapacityStatus {
  if (hours <= 0) return 'free'
  if (hours < capacity - 1e-9) return 'under'
  if (hours <= capacity + 1e-9) return 'at'
  return 'over'
}

function effortHours(task: Task, opts: WorkloadOptions): number {
  const est = Number(task.expected_time) || 0
  if (!opts.remaining) return est
  const left = 1 - Math.min(100, Math.max(0, task.progress || 0)) / 100
  return Math.round(est * left * 100) / 100
}

/** Days a task occupies (start→due inclusive, or just the due/start day). Empty when undated. */
export function taskDays(task: Pick<Task, 'exp_start_date' | 'exp_end_date'>, includeWeekends = false): string[] {
  const start = dateOnly(task.exp_start_date)
  const due = dateOnly(task.exp_end_date)
  if (!start && !due) return []
  if (!start || !due || start > due) return [due ?? start ?? '']
  const all = eachDay(start, due)
  if (includeWeekends) return all
  const weekdays = all.filter((d) => !isWeekend(d))
  return weekdays.length > 0 ? weekdays : [due]
}

/** Hours of one task per day (`{ 'YYYY-MM-DD': hours }`). */
export function taskHoursByDay(task: Task, opts: WorkloadOptions = {}): Record<string, number> {
  const days = taskDays(task, opts.includeWeekends)
  if (days.length === 0) return {}
  const hours = effortHours(task, opts)
  const per = Math.round((hours / days.length) * 100) / 100
  const out: Record<string, number> = {}
  for (const d of days) out[d] = per
  return out
}

/**
 * Hours per user per day for the given days. Multi-assignee tasks count fully
 * for each assignee (ClickUp behaviour). Unassigned tasks land under `UNASSIGNED_USER`.
 */
export const UNASSIGNED_USER = '__unassigned__'

export function hoursPerUserPerDay(
  tasks: Task[],
  days: string[],
  opts: WorkloadOptions = {},
): Map<string, Record<string, TaskShare[]>> {
  const daySet = new Set(days)
  const out = new Map<string, Record<string, TaskShare[]>>()
  for (const t of tasks) {
    if (!opts.includeClosed && isClosedStatus(t.status)) continue
    const byDay = taskHoursByDay(t, opts)
    const owners = t.assignees.length > 0 ? t.assignees : [UNASSIGNED_USER]
    for (const [date, hours] of Object.entries(byDay)) {
      if (!daySet.has(date)) continue
      for (const u of owners) {
        let rec = out.get(u)
        if (!rec) {
          rec = {}
          out.set(u, rec)
        }
        const list = (rec[date] ??= [])
        list.push({ name: t.name, hours })
      }
    }
  }
  return out
}

function buildRow(user: string, days: string[], shares: Record<string, TaskShare[]> | undefined, capacity: number): WorkloadRow {
  const cells = days.map<WorkloadCell>((date) => {
    const list = shares?.[date] ?? []
    const hours = Math.round(list.reduce((s, x) => s + x.hours, 0) * 100) / 100
    const weekend = isWeekend(date)
    return { date, hours, tasks: list, capacity: weekend ? 0 : capacity, status: weekend && hours === 0 ? 'free' : capacityStatus(hours, capacity), weekend }
  })
  return {
    user,
    cells,
    totalHours: Math.round(cells.reduce((s, c) => s + c.hours, 0) * 100) / 100,
    overDays: cells.filter((c) => c.status === 'over').length,
  }
}

/**
 * Rows = `users` (in the given order; users with no work still get a row),
 * columns = every day in `[from, to]`.
 */
export function workloadMatrix(
  tasks: Task[],
  users: string[],
  from: string,
  to: string,
  opts: WorkloadOptions = {},
): WorkloadMatrix {
  const capacity = opts.capacity ?? DEFAULT_CAPACITY_HOURS
  const days = eachDay(from, to)
  const perUser = hoursPerUserPerDay(tasks, days, opts)
  const rows = users.map((u) => buildRow(u, days, perUser.get(u), capacity))
  const unassigned = buildRow(UNASSIGNED_USER, days, perUser.get(UNASSIGNED_USER), capacity)
  const unscheduled = tasks.filter(
    (t) => (opts.includeClosed || !isClosedStatus(t.status)) && !t.exp_start_date && !t.exp_end_date,
  )
  return { days, rows, unassigned, unscheduled, capacity }
}

/** Total scheduled hours per user over the whole window (for the dashboard "workload next 14 days" chart). */
export function workloadTotals(matrix: WorkloadMatrix): Array<{ user: string; hours: number; capacity: number }> {
  const workdays = matrix.days.filter((d) => !isWeekend(d)).length
  return matrix.rows.map((r) => ({ user: r.user, hours: r.totalHours, capacity: workdays * matrix.capacity }))
}
