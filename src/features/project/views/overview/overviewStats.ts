/**
 * Overview widgets model — pure helpers (no React) behind `OverviewView`:
 * tasks by status, the overdue / upcoming / recent lists, per-member counts
 * and the planned-schedule summary. Unit-tested in
 * `__tests__/overviewStats.test.ts`.
 */
import type { Project, Task, TaskStatus } from '@/domain/types'
import { TASK_STATUSES, isClosedStatus } from '@/domain/constants'
import { addDays, dateOnly, diffDays } from '@/domain/dates'
import { daysLate, isOverdue } from '@/domain/deadlines'
import { statusHex } from '@/lib/colors'

export interface StatusSlice {
  status: TaskStatus
  label: string
  value: number
  color: string
}

/** Non-empty status counts in canonical order (donut data). */
export function statusBreakdown(tasks: readonly Task[]): StatusSlice[] {
  return TASK_STATUSES.map((s) => ({
    status: s.value,
    label: s.label,
    value: tasks.filter((t) => t.status === s.value).length,
    color: statusHex(s.value),
  })).filter((s) => s.value > 0)
}

export interface OverdueItem {
  task: Task
  daysLate: number
}

/** Open tasks past their due date, most late first. */
export function overdueTasks(tasks: readonly Task[], today: string): OverdueItem[] {
  return tasks
    .filter((t) => isOverdue(t, today))
    .map((t) => ({ task: t, daysLate: daysLate(t, today) ?? 0 }))
    .sort((a, b) => b.daysLate - a.daysLate || a.task.subject.localeCompare(b.task.subject))
}

/** Open tasks due within the next `days` days (today inclusive), soonest first. */
export function upcomingTasks(tasks: readonly Task[], today: string, days = 7): Task[] {
  const until = addDays(today, days)
  return tasks
    .filter((t) => {
      if (isClosedStatus(t.status)) return false
      const due = dateOnly(t.exp_end_date)
      return due !== null && due >= today && due <= until
    })
    .sort((a, b) => (dateOnly(a.exp_end_date) ?? '').localeCompare(dateOnly(b.exp_end_date) ?? '') || a.subject.localeCompare(b.subject))
}

/** The `n` most recently modified tasks. */
export function recentTasks(tasks: readonly Task[], n = 10): Task[] {
  return [...tasks].sort((a, b) => (a.modified < b.modified ? 1 : a.modified > b.modified ? -1 : 0)).slice(0, n)
}

export interface MemberStat {
  user: string
  open: number
  overdue: number
  done: number
}

/**
 * Per-person counts for `ids` plus every other assignee / completer found in
 * the tasks: open (assigned, not closed), overdue (open and past due) and
 * done (`completed_by`, since ERPNext clears `_assign` on completion).
 */
export function memberStats(tasks: readonly Task[], ids: readonly string[], today: string): MemberStat[] {
  const users = [...ids]
  for (const t of tasks) {
    for (const a of t.assignees) if (!users.includes(a)) users.push(a)
    if (t.completed_by && !users.includes(t.completed_by)) users.push(t.completed_by)
  }
  return users.map((user) => {
    let open = 0
    let overdue = 0
    let done = 0
    for (const t of tasks) {
      if (t.status === 'Completed') {
        if (t.completed_by === user) done++
        continue
      }
      if (isClosedStatus(t.status) || !t.assignees.includes(user)) continue
      open++
      if (isOverdue(t, today)) overdue++
    }
    return { user, open, overdue, done }
  })
}

export interface ScheduleSummary {
  start: string | null
  end: string | null
  /** Planned length in calendar days (null without both dates). */
  plannedDays: number | null
  /** 0–100 share of the planned window that has elapsed (null without both dates). */
  elapsedPercent: number | null
  /** Days until the planned end (negative when past it; null without an end). */
  daysRemaining: number | null
  late: boolean
}

export function scheduleSummary(project: Pick<Project, 'expected_start_date' | 'expected_end_date' | 'status' | 'percent_complete'>, today: string): ScheduleSummary {
  const start = dateOnly(project.expected_start_date)
  const end = dateOnly(project.expected_end_date)
  const plannedDays = start && end ? diffDays(end, start) + 1 : null
  const closed = project.status === 'Completed' || project.status === 'Cancelled'
  const late = !!end && end < today && project.percent_complete < 100 && !closed
  let elapsedPercent: number | null = null
  if (start && end && plannedDays) {
    const elapsed = diffDays(today, start) + 1
    elapsedPercent = Math.min(100, Math.max(0, Math.round((elapsed / plannedDays) * 100)))
  }
  return { start, end, plannedDays, elapsedPercent, daysRemaining: end ? diffDays(end, today) : null, late }
}

export interface TaskCounts {
  total: number
  open: number
  overdue: number
  completed: number
  cancelled: number
  estimatedHours: number
}

export function taskCounts(tasks: readonly Task[], today: string): TaskCounts {
  let open = 0
  let overdue = 0
  let completed = 0
  let cancelled = 0
  let estimatedHours = 0
  for (const t of tasks) {
    estimatedHours += t.expected_time || 0
    if (t.status === 'Completed') completed++
    else if (t.status === 'Cancelled') cancelled++
    else {
      open++
      if (isOverdue(t, today)) overdue++
    }
  }
  return { total: tasks.length, open, overdue, completed, cancelled, estimatedHours: Math.round(estimatedHours * 100) / 100 }
}
