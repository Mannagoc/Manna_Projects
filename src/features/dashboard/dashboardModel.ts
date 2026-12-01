/**
 * Pure view models for the Dashboard (unit-tested): task scoping (project /
 * mine), status and priority breakdowns, tasks per assignee, late days per
 * person, the 14-day workload totals, project cards and the month-over-month
 * KPI comparison. Chart colours are the literal status / priority hexes from
 * `lib/colors` so they survive printing and both themes.
 */
import type { AppUser, Project, Task, TaskPriority } from '@/domain/types'
import { PRIORITIES, PROJECT_STATUS_BY_VALUE, TASK_STATUSES, isClosedStatus } from '@/domain/constants'
import { type LatenessContext, daysLate, isOverdue, personStats } from '@/domain/deadlines'
import { type DashboardKpis, buildDashboardKpis } from '@/domain/reports'
import { addDays, endOfWeek, startOfMonth, startOfWeek } from '@/domain/dates'
import { workloadMatrix, workloadTotals } from '@/domain/workload'
import { priorityHex, statusHex } from '@/lib/colors'

export interface DashboardScope {
  /** Project name, or null for the whole workspace. */
  project: string | null
  /** User id: only tasks assigned to (or completed by) this user. */
  mine: string | null
}

export function scopeTasks(tasks: Task[], scope: DashboardScope): Task[] {
  let out = tasks
  if (scope.project) out = out.filter((t) => t.project === scope.project)
  if (scope.mine) {
    const me = scope.mine
    out = out.filter((t) => t.assignees.includes(me) || t.completed_by === me)
  }
  return out
}

export interface NamedSlice {
  key: string
  label: string
  count: number
  color: string
}

/** One slice per task status (all six, zero counts kept). */
export function statusSlices(tasks: Task[]): NamedSlice[] {
  const counts = new Map<string, number>()
  for (const t of tasks) counts.set(t.status, (counts.get(t.status) ?? 0) + 1)
  return TASK_STATUSES.map((s) => ({ key: s.value, label: s.label, count: counts.get(s.value) ?? 0, color: statusHex(s.value) }))
}

/** Open tasks per priority (most urgent first). */
export function priorityBreakdown(tasks: Task[]): NamedSlice[] {
  const counts = new Map<TaskPriority, number>()
  for (const t of tasks) {
    if (isClosedStatus(t.status)) continue
    counts.set(t.priority, (counts.get(t.priority) ?? 0) + 1)
  }
  return PRIORITIES.map((p) => ({ key: p.value, label: p.label, count: counts.get(p.value) ?? 0, color: priorityHex(p.value) }))
}

export interface AssigneeBucket {
  user: string
  label: string
  open: number
  overdue: number
  completed: number
  total: number
}

/** Tasks per assignee (open / overdue / completed), busiest first, top `limit`. Unassigned open tasks are a bucket of their own. */
export function tasksByAssignee(tasks: Task[], users: AppUser[], today: string, limit = 10): AssigneeBucket[] {
  const nameOf = (id: string) => users.find((u) => u.name === id)?.full_name ?? id
  const buckets = new Map<string, AssigneeBucket>()
  const bucket = (id: string, label: string) => {
    let b = buckets.get(id)
    if (!b) {
      b = { user: id, label, open: 0, overdue: 0, completed: 0, total: 0 }
      buckets.set(id, b)
    }
    return b
  }
  for (const t of tasks) {
    if (t.status === 'Cancelled') continue
    if (t.status === 'Completed') {
      const owners = t.assignees.length > 0 ? t.assignees : t.completed_by ? [t.completed_by] : []
      for (const u of owners) {
        const b = bucket(u, nameOf(u))
        b.completed++
        b.total++
      }
      continue
    }
    const owners = t.assignees.length > 0 ? t.assignees : ['__unassigned__']
    for (const u of owners) {
      const b = bucket(u, u === '__unassigned__' ? 'Unassigned' : nameOf(u))
      if (isOverdue(t, today)) b.overdue++
      else b.open++
      b.total++
    }
  }
  return [...buckets.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label)).slice(0, limit)
}

export interface LateDaysBucket {
  user: string
  label: string
  /** Days late summed over tasks completed late. */
  completedLate: number
  /** Days past due of tasks still open today. */
  stillOverdue: number
  total: number
}

/** Late days per person (completed late + still overdue), worst first, top `limit`. */
export function lateDaysByPerson(tasks: Task[], users: AppUser[], ctx: LatenessContext, limit = 10): LateDaysBucket[] {
  const taskMap = new Map(tasks.map((t) => [t.name, t]))
  const out: LateDaysBucket[] = []
  for (const u of users) {
    const s = personStats(u.name, tasks, ctx)
    const stillOverdue = s.overdueTasks.reduce((sum, name) => {
      const t = taskMap.get(name)
      return sum + (t ? (daysLate(t, ctx.today, { business: ctx.business }) ?? 0) : 0)
    }, 0)
    const total = s.lateDays + stillOverdue
    if (total > 0) out.push({ user: u.name, label: u.full_name, completedLate: s.lateDays, stillOverdue, total })
  }
  return out.sort((a, b) => b.total - a.total || a.label.localeCompare(b.label)).slice(0, limit)
}

export interface WorkloadBar {
  user: string
  label: string
  hours: number
  capacity: number
}

export interface WorkloadChart {
  rows: WorkloadBar[]
  capacity: number
  from: string
  to: string
}

/** Scheduled estimate hours per user over the next `days` days vs capacity (remaining effort of open tasks). */
export function workloadChart(tasks: Task[], users: AppUser[], today: string, days = 14, limit = 12): WorkloadChart {
  const from = today
  const to = addDays(today, days - 1)
  const matrix = workloadMatrix(
    tasks,
    users.map((u) => u.name),
    from,
    to,
    { remaining: true },
  )
  const totals = workloadTotals(matrix)
  const capacity = totals[0]?.capacity ?? 0
  const rows = totals
    .map((t) => ({ user: t.user, label: users.find((u) => u.name === t.user)?.full_name ?? t.user, hours: t.hours, capacity: t.capacity }))
    .filter((r) => r.hours > 0)
    .sort((a, b) => b.hours - a.hours || a.label.localeCompare(b.label))
    .slice(0, limit)
  return { rows, capacity, from, to }
}

export interface ProjectCardModel {
  project: Project
  open: number
  overdue: number
  /** Past the planned end and not finished. */
  late: boolean
  closed: boolean
}

/** Cards for the project grid: active projects first, then by name. */
export function projectCards(projects: Project[], tasks: Task[], today: string): ProjectCardModel[] {
  const counts = new Map<string, { open: number; overdue: number }>()
  for (const t of tasks) {
    if (!t.project || isClosedStatus(t.status)) continue
    const c = counts.get(t.project) ?? { open: 0, overdue: 0 }
    c.open++
    if (isOverdue(t, today)) c.overdue++
    counts.set(t.project, c)
  }
  return projects
    .map((p) => {
      const c = counts.get(p.name) ?? { open: 0, overdue: 0 }
      const closed = PROJECT_STATUS_BY_VALUE[p.status]?.isClosed ?? false
      return { project: p, open: c.open, overdue: c.overdue, late: !closed && !!p.expected_end_date && p.expected_end_date < today && p.percent_complete < 100, closed }
    })
    .sort((a, b) => Number(a.closed) - Number(b.closed) || b.overdue - a.overdue || a.project.project_name.localeCompare(b.project.project_name))
}

export interface DashboardKpiModel {
  current: DashboardKpis
  /** Same KPIs for the previous calendar month (completed / on-time comparison). */
  previousMonth: DashboardKpis
  weekStart: string
  weekEnd: string
  monthStart: string
}

/** This week / this month KPIs plus last month's for deltas. */
export function dashboardKpis(tasks: Task[], ctx: LatenessContext): DashboardKpiModel {
  const weekStart = startOfWeek(ctx.today)
  const weekEnd = endOfWeek(ctx.today)
  const monthStart = startOfMonth(ctx.today)
  const prevEnd = addDays(monthStart, -1)
  const prevStart = startOfMonth(prevEnd)
  const current = buildDashboardKpis(tasks, { ...ctx, weekStart, weekEnd, monthStart })
  const previousMonth = buildDashboardKpis(tasks, { ...ctx, today: prevEnd, weekStart: prevStart, weekEnd: prevEnd, monthStart: prevStart })
  return { current, previousMonth, weekStart, weekEnd, monthStart }
}
