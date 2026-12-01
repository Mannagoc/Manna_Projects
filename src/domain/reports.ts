/**
 * Pure report builders (ARCHITECTURE §1.4, §1.5, §7 Reports). They take
 * already-fetched records and return plain models the reports/dashboard
 * features render and export.
 */
import type { AppUser, Comment, Meeting, Project, Task, TaskStatus, TimeEntry } from './types'
import { PROJECT_STATUS_BY_VALUE, TASK_STATUSES } from './constants'
import { dateOnly, diffDays, formatLongDate } from './dates'
import { classifyComment, parseMeetingNoteComment } from './comments'
import {
  type Extension,
  type LatenessContext,
  type PersonStats,
  type ProjectStats,
  type TaskLateness,
  completionDate,
  isOverdue,
  personStats,
  projectStats,
  responsiblePeople,
  taskLateness,
} from './deadlines'

// ---------------------------------------------------------------------------
// Project completion report
// ---------------------------------------------------------------------------

export interface StatusSlice {
  status: TaskStatus
  label: string
  count: number
  color: string
}

export interface HoursByUser {
  user: string
  hours: number
}

export interface TimelineEvent {
  date: string
  label: string
  kind: 'planned_start' | 'planned_end' | 'actual_start' | 'actual_end' | 'meeting' | 'task_completed' | 'due_moved'
  ref?: string
}

export interface ProjectReportModel {
  project: Project
  statusLabel: string
  stats: ProjectStats
  /** Every task of the project with its lateness summary (sorted: late first, then by due). */
  tasks: TaskLateness[]
  lateTasks: TaskLateness[]
  /** All deadline moves across the project, chronological. */
  extensions: Array<Extension & { task: string; subject: string }>
  people: PersonStats[]
  hoursByUser: HoursByUser[]
  byStatus: StatusSlice[]
  meetings: Meeting[]
  meetingNotes: Array<{ date: string | null; task: string; subject: string; note: string; by: string }>
  timeline: TimelineEvent[]
  generatedAt: string
  /** Days measured as calendar (default) or business days. */
  dayBasis: 'calendar' | 'business'
}

function sortLateness(a: TaskLateness, b: TaskLateness): number {
  const la = a.daysLate ?? -1
  const lb = b.daysLate ?? -1
  if (la !== lb) return lb - la
  const da = a.due ?? '9999'
  const db = b.due ?? '9999'
  return da < db ? -1 : da > db ? 1 : a.subject.localeCompare(b.subject)
}

export function buildProjectReport(project: Project, tasks: Task[], ctx: LatenessContext): ProjectReportModel {
  const mine = tasks.filter((t) => t.project === project.name)
  const stats = projectStats(project, mine, ctx)
  const lateness = mine.map((t) => taskLateness(t, ctx)).sort(sortLateness)
  const lateTasks = lateness.filter((l) => (l.daysLate ?? 0) > 0)

  const people = new Set<string>(project.memberIds)
  for (const t of mine) {
    for (const u of responsiblePeople(t, ctx.comments?.[t.name], ctx.assignmentHistory?.[t.name])) people.add(u)
  }
  const peopleStats = [...people]
    .map((u) => personStats(u, mine, ctx))
    .sort((a, b) => b.late - a.late || b.lateDays - a.lateDays || a.user.localeCompare(b.user))

  const hours = new Map<string, number>()
  const taskNames = new Set(mine.map((t) => t.name))
  for (const e of ctx.timeEntries ?? []) {
    if (e.project !== project.name && !(e.task && taskNames.has(e.task))) continue
    hours.set(e.user, (hours.get(e.user) ?? 0) + (e.hours || 0))
  }
  const hoursByUser = [...hours.entries()]
    .map(([user, h]) => ({ user, hours: Math.round(h * 100) / 100 }))
    .sort((a, b) => b.hours - a.hours)

  const byStatus: StatusSlice[] = TASK_STATUSES.map((s) => ({
    status: s.value,
    label: s.label,
    count: stats.byStatus[s.value] ?? 0,
    color: s.color,
  }))

  const meetings = (ctx.meetings ?? [])
    .filter((m) => m.project === project.name || m.project === null)
    .sort((a, b) => (a.starts_on < b.starts_on ? -1 : 1))

  const meetingNotes: ProjectReportModel['meetingNotes'] = []
  for (const t of mine) {
    for (const c of ctx.comments?.[t.name] ?? []) {
      if (classifyComment(c) !== 'meeting_note') continue
      const info = parseMeetingNoteComment(c)
      meetingNotes.push({ date: info?.date ?? dateOnly(c.creation), task: t.name, subject: t.subject, note: info?.note ?? '', by: c.comment_email })
    }
  }
  meetingNotes.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))

  const extensions = lateness
    .flatMap((l) => l.extensions.map((e) => ({ ...e, task: l.name, subject: l.subject })))
    .sort((a, b) => (a.date < b.date ? -1 : 1))

  const timeline: TimelineEvent[] = []
  if (project.expected_start_date) timeline.push({ date: project.expected_start_date, label: 'Planned start', kind: 'planned_start' })
  if (project.expected_end_date) timeline.push({ date: project.expected_end_date, label: 'Planned end', kind: 'planned_end' })
  if (stats.actualStart) timeline.push({ date: stats.actualStart, label: 'Work started', kind: 'actual_start' })
  if (stats.actualEnd) timeline.push({ date: stats.actualEnd, label: 'Last task completed', kind: 'actual_end' })
  for (const m of meetings) {
    const d = dateOnly(m.starts_on)
    if (d) timeline.push({ date: d, label: m.subject, kind: 'meeting', ref: m.name })
  }
  for (const e of extensions) {
    const d = dateOnly(e.date)
    if (d) timeline.push({ date: d, label: `Due moved: ${e.subject}`, kind: 'due_moved', ref: e.task })
  }
  for (const t of mine) {
    const d = completionDate(t)
    if (d) timeline.push({ date: d, label: `Completed: ${t.subject}`, kind: 'task_completed', ref: t.name })
  }
  timeline.sort((a, b) => a.date.localeCompare(b.date))

  return {
    project,
    statusLabel: PROJECT_STATUS_BY_VALUE[project.status]?.label ?? project.status,
    stats,
    tasks: lateness,
    lateTasks,
    extensions,
    people: peopleStats,
    hoursByUser,
    byStatus,
    meetings,
    meetingNotes,
    timeline,
    generatedAt: ctx.today,
    dayBasis: ctx.business ? 'business' : 'calendar',
  }
}

// ---------------------------------------------------------------------------
// People performance
// ---------------------------------------------------------------------------

export interface PeopleReportRow extends PersonStats {
  full_name: string
  /** Current open workload in estimate hours. */
  openHours: number
}

export interface PeopleReportModel {
  range: { from: string; to: string } | null
  rows: PeopleReportRow[]
  totals: {
    completed: number
    onTime: number
    late: number
    lateDays: number
    openOverdue: number
    hoursLogged: number
    onTimeRate: number | null
  }
  charts: {
    lateDaysByPerson: Array<{ user: string; label: string; value: number }>
    onTimeRateByPerson: Array<{ user: string; label: string; value: number | null }>
    completedByPerson: Array<{ user: string; label: string; onTime: number; late: number }>
  }
}

/**
 * One row per person with something to review, worst lateness first.
 * Without a range: anyone with (historical) work or logged hours.
 * With a range (`ctx.from` and `ctx.to`): only people with activity inside it —
 * a completion or logged hours in the window, or open work that is overdue
 * now. Being merely assigned to open, on-schedule work does not qualify.
 */
export function buildPeopleReport(users: AppUser[], tasks: Task[], ctx: LatenessContext): PeopleReportModel {
  const ranged = !!(ctx.from && ctx.to)
  const rows: PeopleReportRow[] = users
    .map((u) => {
      const s = personStats(u.name, tasks, ctx)
      const openHours = tasks
        .filter((t) => t.assignees.includes(u.name) && t.status !== 'Completed' && t.status !== 'Cancelled')
        .reduce((sum, t) => sum + (t.expected_time || 0), 0)
      return { ...s, full_name: u.full_name, openHours: Math.round(openHours * 100) / 100 }
    })
    .filter((r) => (ranged ? r.completed > 0 || r.hoursLogged > 0 || r.openOverdue > 0 : r.assigned > 0 || r.hoursLogged > 0))
    .sort((a, b) => b.lateDays - a.lateDays || b.late - a.late || a.full_name.localeCompare(b.full_name))

  const totals = rows.reduce(
    (acc, r) => {
      acc.completed += r.completed
      acc.onTime += r.onTime
      acc.late += r.late
      acc.lateDays += r.lateDays
      acc.openOverdue += r.openOverdue
      acc.hoursLogged += r.hoursLogged
      return acc
    },
    { completed: 0, onTime: 0, late: 0, lateDays: 0, openOverdue: 0, hoursLogged: 0, onTimeRate: null as number | null },
  )
  totals.hoursLogged = Math.round(totals.hoursLogged * 100) / 100
  totals.onTimeRate = totals.onTime + totals.late > 0 ? totals.onTime / (totals.onTime + totals.late) : null

  return {
    range: ctx.from && ctx.to ? { from: ctx.from, to: ctx.to } : null,
    rows,
    totals,
    charts: {
      lateDaysByPerson: rows.map((r) => ({ user: r.user, label: r.full_name, value: r.lateDays })),
      onTimeRateByPerson: rows.map((r) => ({ user: r.user, label: r.full_name, value: r.onTimeRate })),
      completedByPerson: rows.map((r) => ({ user: r.user, label: r.full_name, onTime: r.onTime, late: r.late })),
    },
  }
}

// ---------------------------------------------------------------------------
// Lateness ledger
// ---------------------------------------------------------------------------

export interface LatenessLedgerRow {
  task: string
  subject: string
  project: string | null
  projectName: string
  status: TaskStatus
  responsible: string[]
  due: string | null
  originalDue: string | null
  completedOn: string | null
  /** Days late vs the current due (open tasks: as of today). */
  daysLate: number
  lateVsOriginal: number
  extensionCount: number
  extendedDays: number
  lastMove: Extension | null
  reasons: string[]
  /** 'late' = completed late, 'overdue' = still open past due, 'extended' = only the deadline moved. */
  kind: 'late' | 'overdue' | 'extended'
}

/** Rows for every task that was late, is overdue, or had its deadline moved. */
export function buildLatenessLedger(tasks: Task[], ctx: LatenessContext, projects: Project[] = []): LatenessLedgerRow[] {
  const projectName = (name: string | null) => projects.find((p) => p.name === name)?.project_name ?? name ?? ''
  const rows: LatenessLedgerRow[] = []
  for (const t of tasks) {
    const l = taskLateness(t, ctx)
    const late = (l.daysLate ?? 0) > 0
    const moved = l.extensions.length > 0
    if (!late && !moved) continue
    const kind: LatenessLedgerRow['kind'] = late ? (t.status === 'Completed' ? 'late' : isOverdue(t, ctx.today) ? 'overdue' : 'late') : 'extended'
    rows.push({
      task: t.name,
      subject: t.subject,
      project: t.project,
      projectName: projectName(t.project),
      status: t.status,
      responsible: l.responsible,
      due: l.due,
      originalDue: l.originalDue,
      completedOn: l.completedOn,
      daysLate: l.daysLate ?? 0,
      lateVsOriginal: l.lateVsOriginal ?? 0,
      extensionCount: l.extensionCount,
      extendedDays: l.extendedDays,
      lastMove: l.extensions[l.extensions.length - 1] ?? null,
      reasons: l.extensions.map((e) => e.reason).filter((r): r is string => !!r),
      kind,
    })
  }
  return rows.sort((a, b) => b.daysLate - a.daysLate || b.extendedDays - a.extendedDays || a.subject.localeCompare(b.subject))
}

/** Plain string rows (header first) for CSV/XLSX export of the ledger. */
export function ledgerToRows(rows: LatenessLedgerRow[], users: AppUser[] = []): string[][] {
  const nameOf = (id: string) => users.find((u) => u.name === id)?.full_name ?? id
  const header = [
    'Task',
    'Subject',
    'Project',
    'Status',
    'Responsible',
    'Original due',
    'Current due',
    'Completed on',
    'Days late',
    'Late vs original',
    'Deadline moves',
    'Days extended',
    'Reasons',
  ]
  const body = rows.map((r) => [
    r.task,
    r.subject,
    r.projectName,
    r.status,
    r.responsible.map(nameOf).join(', '),
    r.originalDue ? formatLongDate(r.originalDue) : '',
    r.due ? formatLongDate(r.due) : '',
    r.completedOn ? formatLongDate(r.completedOn) : '',
    String(r.daysLate),
    String(r.lateVsOriginal),
    String(r.extensionCount),
    String(r.extendedDays),
    r.reasons.join(' | '),
  ])
  return [header, ...body]
}

// ---------------------------------------------------------------------------
// Dashboard KPIs
// ---------------------------------------------------------------------------

export interface DashboardKpis {
  open: number
  overdue: number
  dueThisWeek: number
  completedThisMonth: number
  onTimeRate: number | null
  hoursThisWeek: number
}

export function buildDashboardKpis(
  tasks: Task[],
  ctx: LatenessContext & { weekStart: string; weekEnd: string; monthStart: string },
): DashboardKpis {
  const open = tasks.filter((t) => t.status !== 'Completed' && t.status !== 'Cancelled')
  const completedThisMonth = tasks.filter((t) => {
    const d = completionDate(t)
    return d !== null && d >= ctx.monthStart && d <= ctx.today
  })
  const withDue = completedThisMonth.filter((t) => dateOnly(t.exp_end_date))
  const onTime = withDue.filter((t) => diffDays(completionDate(t), dateOnly(t.exp_end_date)) <= 0).length
  const hoursThisWeek = (ctx.timeEntries ?? [])
    .filter((e) => e.date >= ctx.weekStart && e.date <= ctx.weekEnd)
    .reduce((s, e) => s + (e.hours || 0), 0)
  return {
    open: open.length,
    overdue: open.filter((t) => isOverdue(t, ctx.today)).length,
    dueThisWeek: open.filter((t) => {
      const d = dateOnly(t.exp_end_date)
      return d !== null && d >= ctx.weekStart && d <= ctx.weekEnd
    }).length,
    completedThisMonth: completedThisMonth.length,
    onTimeRate: withDue.length > 0 ? onTime / withDue.length : null,
    hoursThisWeek: Math.round(hoursThisWeek * 100) / 100,
  }
}

/** Comments count per task helper for activity widgets. */
export function countComments(comments: Record<string, Comment[]> | undefined): number {
  if (!comments) return 0
  return Object.values(comments).reduce((n, list) => n + list.filter((c) => c.comment_type === 'Comment').length, 0)
}

/** Hours per user from time entries (any scope). */
export function hoursByUser(entries: TimeEntry[]): HoursByUser[] {
  const m = new Map<string, number>()
  for (const e of entries) m.set(e.user, (m.get(e.user) ?? 0) + (e.hours || 0))
  return [...m.entries()].map(([user, h]) => ({ user, hours: Math.round(h * 100) / 100 })).sort((a, b) => b.hours - a.hours)
}
