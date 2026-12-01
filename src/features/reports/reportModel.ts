/**
 * Pure view models for the Reports page (unit-tested): the Projects tab rows,
 * the filters of each tab and a few shared formatters. The heavy lifting is in
 * `domain/deadlines` and `domain/reports`; this file only shapes their output
 * for the tables, charts and exports.
 */
import type { AppUser, Project, ProjectStatus, Task, TaskStatus } from '@/domain/types'
import { GENERAL_SPACE, PROJECT_STATUSES, PROJECT_STATUS_BY_VALUE, isClosedStatus } from '@/domain/constants'
import { type LatenessContext, type ProjectStats, projectStats } from '@/domain/deadlines'
import type { LatenessLedgerRow } from '@/domain/reports'
import { formatHours, percent } from '@/domain/format'
import { addDays, dateOnly, minDate } from '@/domain/dates'

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

/** `0.857` → "86%"; null → "—". */
export function formatRate(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return '—'
  return percent(rate * 100)
}

/** Whole days, "—" when unknown. */
export function formatDays(days: number | null | undefined): string {
  if (days === null || days === undefined || !Number.isFinite(days)) return '—'
  return String(days)
}

export function formatHoursShort(hours: number): string {
  return hours > 0 ? formatHours(hours) : '—'
}

/** Display name for a user id. */
export function userName(users: ReadonlyMap<string, AppUser> | AppUser[], id: string): string {
  if (Array.isArray(users)) return users.find((u) => u.name === id)?.full_name ?? id
  return users.get(id)?.full_name ?? id
}

/** `manna-projects-<base>-<date>` (no extension). */
export function exportFilename(base: string, date: string): string {
  return `manna-projects-${base}-${date}`
}

// ---------------------------------------------------------------------------
// Projects tab
// ---------------------------------------------------------------------------

export interface ProjectRow {
  project: Project
  name: string
  title: string
  space: string
  status: ProjectStatus
  statusLabel: string
  stats: ProjectStats
  /** Completed tasks that had a due date (the on-time rate's denominator). */
  completedWithDue: number
  /** …of which finished after the due date. */
  lateCompleted: number
}

/** One row per project with its `projectStats`. */
export function buildProjectRows(projects: Project[], tasks: Task[], ctx: LatenessContext): ProjectRow[] {
  const byProject = new Map<string, Task[]>()
  for (const t of tasks) {
    if (!t.project) continue
    const list = byProject.get(t.project)
    if (list) list.push(t)
    else byProject.set(t.project, [t])
  }
  return projects.map((p) => {
    const mine = byProject.get(p.name) ?? []
    const stats = projectStats(p, mine, ctx)
    return {
      project: p,
      name: p.name,
      title: p.project_name,
      space: p.project_type ?? GENERAL_SPACE,
      status: p.status,
      statusLabel: PROJECT_STATUS_BY_VALUE[p.status]?.label ?? p.status,
      stats,
      completedWithDue: mine.filter((t) => t.status === 'Completed' && dateOnly(t.exp_end_date) !== null).length,
      lateCompleted: stats.lateTasks.filter((l) => l.status === 'Completed').length,
    }
  })
}

export type ProjectStatusFilter = 'all' | 'active' | ProjectStatus

export interface ProjectRowFilters {
  status: ProjectStatusFilter
  /** Space name or 'all'. */
  space: string
  search: string
}

export const DEFAULT_PROJECT_FILTERS: ProjectRowFilters = { status: 'active', space: 'all', search: '' }

export function filterProjectRows(rows: ProjectRow[], f: ProjectRowFilters): ProjectRow[] {
  const q = f.search.trim().toLowerCase()
  return rows.filter((r) => {
    if (f.status === 'active') {
      if (PROJECT_STATUS_BY_VALUE[r.status]?.isClosed) return false
    } else if (f.status !== 'all' && r.status !== f.status) return false
    if (f.space !== 'all' && r.space !== f.space) return false
    if (q && !r.title.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q)) return false
    return true
  })
}

export const PROJECT_STATUS_OPTIONS: ReadonlyArray<{ value: ProjectStatusFilter; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'all', label: 'All statuses' },
  ...PROJECT_STATUSES.map((s) => ({ value: s.value, label: s.label })),
]

export interface ProjectTotals {
  projects: number
  total: number
  open: number
  overdue: number
  completed: number
  lateCount: number
  extensionDays: number
  hoursLogged: number
  onTimeRate: number | null
}

export function projectTotals(rows: ProjectRow[]): ProjectTotals {
  let withDue = 0
  let late = 0
  const t = rows.reduce<ProjectTotals>(
    (acc, r) => {
      acc.total += r.stats.total
      acc.open += r.stats.open
      acc.overdue += r.stats.overdue
      acc.completed += r.stats.completed
      acc.lateCount += r.stats.lateCount
      acc.extensionDays += r.stats.extensionDays
      acc.hoursLogged += r.stats.hoursLogged
      withDue += r.completedWithDue
      late += r.lateCompleted
      return acc
    },
    { projects: rows.length, total: 0, open: 0, overdue: 0, completed: 0, lateCount: 0, extensionDays: 0, hoursLogged: 0, onTimeRate: null },
  )
  t.hoursLogged = Math.round(t.hoursLogged * 100) / 100
  t.onTimeRate = withDue > 0 ? (withDue - late) / withDue : null
  return t
}

// ---------------------------------------------------------------------------
// People tab
// ---------------------------------------------------------------------------

export type RangePreset = '30d' | '90d' | 'month' | 'lastMonth' | 'all' | 'custom'

export const RANGE_PRESETS: ReadonlyArray<{ value: RangePreset; label: string }> = [
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'month', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom' },
]

/** `[from, to]` for a preset (`null` = no window). */
export function presetRange(preset: RangePreset, today: string): { from: string | null; to: string | null } {
  switch (preset) {
    case '30d':
      return { from: addDays(today, -29), to: today }
    case '90d':
      return { from: addDays(today, -89), to: today }
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today }
    case 'lastMonth': {
      const firstOfThis = `${today.slice(0, 7)}-01`
      const lastOfPrev = addDays(firstOfThis, -1)
      return { from: `${lastOfPrev.slice(0, 7)}-01`, to: lastOfPrev }
    }
    default:
      return { from: null, to: null }
  }
}

// ---------------------------------------------------------------------------
// Lateness ledger
// ---------------------------------------------------------------------------

export type LedgerKindFilter = 'all' | 'late' | 'overdue' | 'extended' | 'open' | 'completed'

export const LEDGER_KIND_OPTIONS: ReadonlyArray<{ value: LedgerKindFilter; label: string }> = [
  { value: 'all', label: 'All rows' },
  { value: 'late', label: 'Completed late' },
  { value: 'overdue', label: 'Overdue now' },
  { value: 'extended', label: 'Deadline moved only' },
  { value: 'open', label: 'Open tasks' },
  { value: 'completed', label: 'Completed tasks' },
]

export interface LedgerFilters {
  /** Project name or null. */
  project: string | null
  /** User id or null. */
  person: string | null
  kind: LedgerKindFilter
  /** Window on the completion date (completed tasks) or the due date (open tasks). */
  from: string | null
  to: string | null
}

export const DEFAULT_LEDGER_FILTERS: LedgerFilters = { project: null, person: null, kind: 'all', from: null, to: null }

/** The date a ledger row is placed on: completion for completed tasks, else the due date. */
export function ledgerRowDate(row: LatenessLedgerRow): string | null {
  return row.completedOn ?? row.due
}

export function filterLedger(rows: LatenessLedgerRow[], f: LedgerFilters): LatenessLedgerRow[] {
  return rows.filter((r) => {
    if (f.project && r.project !== f.project) return false
    if (f.person && !r.responsible.includes(f.person)) return false
    switch (f.kind) {
      case 'late':
      case 'overdue':
      case 'extended':
        if (r.kind !== f.kind) return false
        break
      case 'open':
        if (isClosedStatus(r.status)) return false
        break
      case 'completed':
        if (r.status !== 'Completed') return false
        break
      default:
        break
    }
    if (f.from || f.to) {
      const d = ledgerRowDate(r)
      if (!d) return false
      if (f.from && d < f.from) return false
      if (f.to && d > f.to) return false
    }
    return true
  })
}

export const LEDGER_KIND_LABEL: Record<LatenessLedgerRow['kind'], string> = {
  late: 'Completed late',
  overdue: 'Overdue',
  extended: 'Deadline moved',
}

// ---------------------------------------------------------------------------
// Date spans
// ---------------------------------------------------------------------------

/** Earliest date worth querying meetings from: project starts and task creations, else a year ago. */
export function workspaceSpanStart(projects: Project[], tasks: Task[], today: string): string {
  const earliest = minDate(...projects.map((p) => p.expected_start_date), ...tasks.map((t) => dateOnly(t.creation)))
  return earliest ?? addDays(today, -365)
}

/** Tasks of the project (or all when `project` is null). */
export function tasksInProject(tasks: Task[], project: string | null): Task[] {
  return project ? tasks.filter((t) => t.project === project) : tasks
}

/** Tasks the user is responsible for right now (assignee) or finished (`completed_by`). */
export function tasksOfUser(tasks: Task[], user: string): Task[] {
  return tasks.filter((t) => t.assignees.includes(user) || t.completed_by === user)
}

export function isOpenStatus(status: TaskStatus): boolean {
  return !isClosedStatus(status)
}
