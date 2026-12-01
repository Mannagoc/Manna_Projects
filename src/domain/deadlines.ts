/**
 * Lateness math — ARCHITECTURE §6, unit-tested in __tests__/deadlines.test.ts.
 *
 * All day arithmetic is on calendar dates (`YYYY-MM-DD`); the time part of
 * `exp_end_date` is ignored. Pass `{ business: true }` for the working-day
 * variant (weekends excluded).
 */
import type { Comment, Meeting, Project, Task, TaskStatus, TimeEntry, VersionEntry } from './types'
import { TASK_STATUSES, isClosedStatus } from './constants'
import { businessDays, dateOnly, diffDays, eachDay, maxDate, minDate, parseLooseDate } from './dates'
import { isCompletionComment, parseCompletionComment, parseDueMovedComment } from './comments'

export interface LatenessOptions {
  /** Count working days (Mon–Fri) instead of calendar days. */
  business?: boolean
}

export interface Extension {
  /** When the move happened (Datetime of the Version / Comment). */
  date: string
  /** User id (or display name when only a name was recorded). */
  by: string | null
  /** `YYYY-MM-DD` before the move (null = no due before). */
  from: string | null
  /** `YYYY-MM-DD` after the move (null = due removed). */
  to: string | null
  /** Signed delta in calendar days (`to − from`); 0 when either side is missing. */
  days: number
  reason: string | null
  source: 'version' | 'comment'
}

/** Everything the report builders need, keyed by task name where applicable. */
export interface LatenessContext {
  today: string
  versions?: Record<string, VersionEntry[]>
  comments?: Record<string, Comment[]>
  /** ToDo-based historical assignees per task (best effort). */
  assignmentHistory?: Record<string, string[]>
  timeEntries?: TimeEntry[]
  meetings?: Meeting[]
  business?: boolean
  /** Optional reporting window (`YYYY-MM-DD`, inclusive) applied to completions / hours. */
  from?: string
  to?: string
}

function dayDiff(a: string, b: string, business?: boolean): number {
  return business ? businessDays(a, b) : diffDays(a, b)
}

/** `YYYY-MM-DD` part of `exp_end_date`. */
export function dueDate(task: Pick<Task, 'exp_end_date'>): string | null {
  return dateOnly(task.exp_end_date)
}

/** `YYYY-MM-DD` part of `exp_start_date`. */
export function startDate(task: Pick<Task, 'exp_start_date'>): string | null {
  return dateOnly(task.exp_start_date)
}

export function isClosed(task: Pick<Task, 'status'>): boolean {
  return isClosedStatus(task.status)
}

/** Date the task was finished (`completed_on`, falling back to the `modified` date for Completed tasks). */
export function completionDate(task: Pick<Task, 'status' | 'completed_on' | 'modified'>): string | null {
  if (task.status !== 'Completed') return null
  return dateOnly(task.completed_on) ?? dateOnly(task.modified)
}

/**
 * Completed: `completed_on − date(exp_end_date)` (≥ 0).
 * Open: `today − date(exp_end_date)` if positive, else 0.
 * null when there is no due date, or the task is Cancelled.
 */
export function daysLate(
  task: Pick<Task, 'status' | 'exp_end_date' | 'completed_on' | 'modified'>,
  today: string,
  opts: LatenessOptions = {},
): number | null {
  const due = dueDate(task)
  if (!due) return null
  if (task.status === 'Cancelled') return null
  if (task.status === 'Completed') {
    const done = completionDate(task) ?? today
    return Math.max(0, dayDiff(done, due, opts.business))
  }
  return Math.max(0, dayDiff(today, due, opts.business))
}

/** Signed completion offset: negative = finished early, positive = late; null without due/completion. */
export function completionOffset(
  task: Pick<Task, 'status' | 'exp_end_date' | 'completed_on' | 'modified'>,
  opts: LatenessOptions = {},
): number | null {
  const due = dueDate(task)
  const done = completionDate(task)
  if (!due || !done) return null
  return dayDiff(done, due, opts.business)
}

/** Non-closed task whose due date is strictly before today (independent of the `Overdue` status). */
export function isOverdue(task: Pick<Task, 'status' | 'exp_end_date'>, today: string): boolean {
  if (isClosedStatus(task.status)) return false
  const due = dueDate(task)
  return due !== null && due < today
}

/** Due today (non-closed). */
export function isDueToday(task: Pick<Task, 'status' | 'exp_end_date'>, today: string): boolean {
  if (isClosedStatus(task.status)) return false
  return dueDate(task) === today
}

function sortByDate<T extends { date: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

function versionMoves(versions: VersionEntry[] | undefined): Extension[] {
  const out: Extension[] = []
  for (const v of versions ?? []) {
    for (const change of v.changed ?? []) {
      const [field, oldValue, newValue] = change
      if (field !== 'exp_end_date') continue
      const from = oldValue == null || oldValue === '' ? null : parseLooseDate(String(oldValue))
      const to = newValue == null || newValue === '' ? null : parseLooseDate(String(newValue))
      if (from === to) continue
      out.push({
        date: v.creation,
        by: v.owner,
        from,
        to,
        days: from && to ? diffDays(to, from) : 0,
        reason: null,
        source: 'version',
      })
    }
  }
  return sortByDate(out)
}

function commentMoves(comments: Comment[] | undefined): Extension[] {
  const out: Extension[] = []
  for (const c of comments ?? []) {
    if (c.comment_type !== 'Comment') continue
    const info = parseDueMovedComment(c)
    if (!info) continue
    if (info.from === info.to) continue
    out.push({
      date: c.creation,
      by: info.by ?? c.comment_email,
      from: info.from,
      to: info.to,
      days: info.from && info.to ? diffDays(info.to, info.from) : 0,
      reason: info.reason,
      source: 'comment',
    })
  }
  return sortByDate(out)
}

/**
 * All due-date moves, chronological. Versions are the primary source; the
 * app's "Due date moved" comments fill in reasons and any moves that happened
 * before change tracking was enabled (deduplicated on from→to within a day).
 */
export function extensions(
  _task: Pick<Task, 'name'>,
  versions: VersionEntry[] | undefined,
  comments: Comment[] | undefined,
): Extension[] {
  const fromVersions = versionMoves(versions)
  const fromComments = commentMoves(comments)
  if (fromVersions.length === 0) return fromComments
  const unmatched = [...fromComments]
  const merged = fromVersions.map((v) => {
    const idx = unmatched.findIndex(
      (c) => c.from === v.from && c.to === v.to && Math.abs(diffDays(dateOnly(c.date), dateOnly(v.date))) <= 1,
    )
    if (idx === -1) return v
    const [c] = unmatched.splice(idx, 1)
    return { ...v, reason: c?.reason ?? null, by: v.by ?? c?.by ?? null }
  })
  return sortByDate([...merged, ...unmatched])
}

/**
 * The first due date the task ever had: the old value of the first move (or
 * its new value when the first move set the date), else the current due.
 */
export function originalDue(
  task: Pick<Task, 'name' | 'exp_end_date'>,
  versions: VersionEntry[] | undefined,
  comments: Comment[] | undefined,
): string | null {
  const moves = extensions(task, versions, comments)
  for (const m of moves) {
    if (m.from) return m.from
    if (m.to) return m.to
  }
  return dueDate(task)
}

/** Sum of the positive deltas (days the deadline was pushed out). */
export function extendedDays(ext: Extension[]): number {
  return ext.reduce((sum, e) => sum + Math.max(0, e.days), 0)
}

/** Number of moves that pushed the deadline later. */
export function extensionCount(ext: Extension[]): number {
  return ext.filter((e) => e.days > 0).length
}

/** Number of moves in any direction (incl. clearing / first setting the date). */
export function moveCount(ext: Extension[]): number {
  return ext.length
}

/**
 * Lateness measured against the ORIGINAL due date (ignores extensions):
 * Completed → `completed_on − originalDue` (≥ 0); open → `today − originalDue` (≥ 0).
 */
export function lateVsOriginal(
  task: Pick<Task, 'name' | 'status' | 'exp_end_date' | 'completed_on' | 'modified'>,
  versions: VersionEntry[] | undefined,
  comments: Comment[] | undefined,
  today: string,
  opts: LatenessOptions = {},
): number | null {
  const orig = originalDue(task, versions, comments)
  if (!orig) return null
  if (task.status === 'Cancelled') return null
  if (task.status === 'Completed') {
    const done = completionDate(task) ?? today
    return Math.max(0, dayDiff(done, orig, opts.business))
  }
  return Math.max(0, dayDiff(today, orig, opts.business))
}

/**
 * Current `_assign` ∪ `completed_by` ∪ users named in the completion comment ∪
 * ToDo history (any status) when provided. Order preserved, de-duplicated.
 */
export function responsiblePeople(
  task: Pick<Task, 'assignees' | 'completed_by'>,
  comments: Comment[] | undefined,
  history?: string[],
): string[] {
  const out: string[] = []
  const push = (u: string | null | undefined) => {
    if (u && !out.includes(u)) out.push(u)
  }
  for (const a of task.assignees ?? []) push(a)
  push(task.completed_by)
  for (const c of comments ?? []) {
    if (c.comment_type !== 'Comment' || !isCompletionComment(c)) continue
    const info = parseCompletionComment(c)
    for (const u of info?.users ?? []) push(u)
  }
  for (const u of history ?? []) push(u)
  return out
}

// ---------------------------------------------------------------------------
// Per-task summary
// ---------------------------------------------------------------------------

export interface TaskLateness {
  name: string
  subject: string
  project: string | null
  status: TaskStatus
  due: string | null
  originalDue: string | null
  completedOn: string | null
  daysLate: number | null
  lateVsOriginal: number | null
  extensions: Extension[]
  extensionCount: number
  extendedDays: number
  responsible: string[]
}

export function taskLateness(task: Task, ctx: LatenessContext): TaskLateness {
  const versions = ctx.versions?.[task.name]
  const comments = ctx.comments?.[task.name]
  const ext = extensions(task, versions, comments)
  const opts = { business: ctx.business }
  return {
    name: task.name,
    subject: task.subject,
    project: task.project,
    status: task.status,
    due: dueDate(task),
    originalDue: originalDue(task, versions, comments),
    completedOn: completionDate(task),
    daysLate: daysLate(task, ctx.today, opts),
    lateVsOriginal: lateVsOriginal(task, versions, comments, ctx.today, opts),
    extensions: ext,
    extensionCount: extensionCount(ext),
    extendedDays: extendedDays(ext),
    responsible: responsiblePeople(task, comments, ctx.assignmentHistory?.[task.name]),
  }
}

// ---------------------------------------------------------------------------
// Per-person stats
// ---------------------------------------------------------------------------

export interface PersonStats {
  user: string
  /** Tasks the person is (or was) responsible for. */
  assigned: number
  open: number
  completed: number
  /** Completed with a due date that was met. */
  onTime: number
  /** Completed after the due date. */
  late: number
  lateDays: number
  maxLate: number
  avgLate: number
  openOverdue: number
  hoursLogged: number
  /** `onTime / (onTime + late)`; null when the person completed nothing with a due date. */
  onTimeRate: number | null
  lateTasks: string[]
  overdueTasks: string[]
}

function inWindow(date: string | null, ctx: LatenessContext): boolean {
  if (!date) return false
  if (ctx.from && date < ctx.from) return false
  if (ctx.to && date > ctx.to) return false
  return true
}

export function personStats(user: string, tasks: Task[], ctx: LatenessContext): PersonStats {
  const mine = tasks.filter((t) =>
    responsiblePeople(t, ctx.comments?.[t.name], ctx.assignmentHistory?.[t.name]).includes(user),
  )
  const opts = { business: ctx.business }
  let completed = 0
  let onTime = 0
  let late = 0
  let lateDays = 0
  let maxLate = 0
  let open = 0
  let openOverdue = 0
  const lateTasks: string[] = []
  const overdueTasks: string[] = []
  for (const t of mine) {
    if (t.status === 'Completed') {
      const done = completionDate(t)
      if ((ctx.from || ctx.to) && !inWindow(done, ctx)) continue
      completed++
      const dl = daysLate(t, ctx.today, opts)
      if (dl === null) continue
      if (dl > 0) {
        late++
        lateDays += dl
        maxLate = Math.max(maxLate, dl)
        lateTasks.push(t.name)
      } else {
        onTime++
      }
    } else if (t.status !== 'Cancelled') {
      open++
      if (isOverdue(t, ctx.today)) {
        openOverdue++
        overdueTasks.push(t.name)
      }
    }
  }
  const hoursLogged = (ctx.timeEntries ?? [])
    .filter((e) => e.user === user && (!(ctx.from || ctx.to) || inWindow(e.date, ctx)))
    .reduce((s, e) => s + (e.hours || 0), 0)
  return {
    user,
    assigned: mine.length,
    open,
    completed,
    onTime,
    late,
    lateDays,
    maxLate,
    avgLate: late > 0 ? Math.round((lateDays / late) * 10) / 10 : 0,
    openOverdue,
    hoursLogged: Math.round(hoursLogged * 100) / 100,
    onTimeRate: onTime + late > 0 ? onTime / (onTime + late) : null,
    lateTasks,
    overdueTasks,
  }
}

// ---------------------------------------------------------------------------
// Project stats
// ---------------------------------------------------------------------------

export interface ProjectStats {
  project: string
  /** `expected_start_date → expected_end_date` (null without both). */
  plannedDays: number | null
  /** min(task act_start_date / creation) */
  actualStart: string | null
  /** max(completed_on) */
  actualEnd: string | null
  actualDays: number | null
  /** `actualEnd − expected_end_date` if positive. */
  extensionDays: number
  byStatus: Record<TaskStatus, number>
  total: number
  completed: number
  cancelled: number
  open: number
  overdue: number
  lateTasks: TaskLateness[]
  lateCount: number
  totalLateDays: number
  /** Sum over tasks of the deadline extensions. */
  dueMoves: number
  extendedDays: number
  meetingCount: number
  commentCount: number
  hoursLogged: number
  estimatedHours: number
  onTimeRate: number | null
  percentComplete: number
}

export function projectStats(project: Project, tasks: Task[], ctx: LatenessContext): ProjectStats {
  const mine = tasks.filter((t) => t.project === project.name)
  const opts = { business: ctx.business }
  const byStatus = Object.fromEntries(TASK_STATUSES.map((s) => [s.value, 0])) as Record<TaskStatus, number>
  for (const t of mine) byStatus[t.status] = (byStatus[t.status] ?? 0) + 1

  const lateness = mine.map((t) => taskLateness(t, ctx))
  const lateTasks = lateness.filter((l) => (l.daysLate ?? 0) > 0)
  const completed = byStatus.Completed
  const cancelled = byStatus.Cancelled
  const open = mine.length - completed - cancelled
  const overdue = mine.filter((t) => isOverdue(t, ctx.today)).length
  const completedWithDue = lateness.filter((l) => l.status === 'Completed' && l.daysLate !== null)
  const lateCompleted = completedWithDue.filter((l) => (l.daysLate ?? 0) > 0).length

  const actualStart = minDate(...mine.map((t) => t.act_start_date ?? dateOnly(t.creation)))
  const actualEnd = maxDate(...mine.filter((t) => t.status === 'Completed').map((t) => completionDate(t)))
  const plannedDays =
    project.expected_start_date && project.expected_end_date
      ? dayDiff(project.expected_end_date, project.expected_start_date, opts.business)
      : null
  const actualDays = actualStart && actualEnd ? dayDiff(actualEnd, actualStart, opts.business) : null
  const extensionDays =
    actualEnd && project.expected_end_date ? Math.max(0, dayDiff(actualEnd, project.expected_end_date, opts.business)) : 0

  const comments = mine.reduce(
    (n, t) => n + (ctx.comments?.[t.name] ?? []).filter((c) => c.comment_type === 'Comment').length,
    0,
  )
  const hoursLogged = (ctx.timeEntries ?? [])
    .filter((e) => e.project === project.name || (e.task && mine.some((t) => t.name === e.task)))
    .reduce((s, e) => s + (e.hours || 0), 0)
  const meetingCount = (ctx.meetings ?? []).filter((m) => m.project === project.name || m.project === null).length

  return {
    project: project.name,
    plannedDays,
    actualStart,
    actualEnd,
    actualDays,
    extensionDays,
    byStatus,
    total: mine.length,
    completed,
    cancelled,
    open,
    overdue,
    lateTasks,
    lateCount: lateTasks.length,
    totalLateDays: lateTasks.reduce((s, l) => s + (l.daysLate ?? 0), 0),
    dueMoves: lateness.reduce((s, l) => s + l.extensionCount, 0),
    extendedDays: lateness.reduce((s, l) => s + l.extendedDays, 0),
    meetingCount,
    commentCount: comments,
    hoursLogged: Math.round(hoursLogged * 100) / 100,
    estimatedHours: Math.round(mine.reduce((s, t) => s + (t.expected_time || 0), 0) * 100) / 100,
    onTimeRate: completedWithDue.length > 0 ? (completedWithDue.length - lateCompleted) / completedWithDue.length : null,
    percentComplete: mine.length > 0 ? Math.round(((completed + cancelled) / mine.length) * 10000) / 100 : 0,
  }
}

// ---------------------------------------------------------------------------
// Burndown
// ---------------------------------------------------------------------------

export interface BurndownPoint {
  date: string
  /** Tasks created on/before the day. */
  total: number
  /** Completed (or cancelled) on/before the day. */
  completed: number
  remaining: number
  /** Linear ideal line from the first day's remaining to 0. */
  ideal: number
}

/** One point per calendar day in `[from, to]`. */
export function burndownSeries(tasks: Task[], from: string, to: string): BurndownPoint[] {
  const days = eachDay(from, to)
  if (days.length === 0) return []
  const created = tasks.map((t) => dateOnly(t.creation) ?? from)
  const closedOn = tasks.map((t) =>
    t.status === 'Completed' ? completionDate(t) : t.status === 'Cancelled' ? dateOnly(t.modified) : null,
  )
  const points: BurndownPoint[] = days.map((date) => {
    let total = 0
    let completed = 0
    for (let i = 0; i < tasks.length; i++) {
      const c = created[i] ?? from
      if (c > date) continue
      total++
      const done = closedOn[i]
      if (done && done <= date) completed++
    }
    return { date, total, completed, remaining: total - completed, ideal: 0 }
  })
  const startRemaining = points[0]?.remaining ?? 0
  const n = points.length - 1
  points.forEach((p, i) => {
    p.ideal = n > 0 ? Math.round((startRemaining * (n - i)) / n) : startRemaining
  })
  return points
}
