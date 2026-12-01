/**
 * Activity feed model — pure helpers (no React) that turn a project's tasks,
 * Version entries and comments into one chronological feed for
 * `ActivityView`: event building, filter chips, person filter, grouping by
 * day and relative timestamps. Unit-tested in `__tests__/feed.test.ts`.
 */
import type { Comment, Task, VersionEntry, VersionValue } from '@/domain/types'
import { COLUMN_BY_KEY, PRIORITY_BY_VALUE, STATUS_BY_VALUE } from '@/domain/constants'
import { classifyComment, parseCompletionComment, parseDueMovedComment, parseMeetingNoteComment } from '@/domain/comments'
import { addDays, dateOnly, formatDate, formatLongDate, parseDateTime } from '@/domain/dates'
import { stripHtml, truncate } from '@/domain/format'

export type FeedKind = 'created' | 'completed' | 'modified' | 'change' | 'status' | 'comment' | 'completion' | 'due_moved' | 'meeting_note'
export type FeedFilter = 'all' | 'comments' | 'changes' | 'status'

export const FEED_FILTERS: ReadonlyArray<{ value: FeedFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'comments', label: 'Comments' },
  { value: 'changes', label: 'Changes' },
  { value: 'status', label: 'Status' },
]

export interface FeedEvent {
  id: string
  kind: FeedKind
  /** Datetime `YYYY-MM-DD HH:mm:ss`. */
  at: string
  /** Actor user id (null when unknown). */
  actor: string | null
  /** Display name recorded with the event (comments carry `comment_by`). */
  actorName: string | null
  task: Task
  /** Verb phrase after the actor's name ("completed the task"). */
  summary: string
  /** Secondary line (field changes, parsed comment details); plain text. */
  detail: string | null
  /** Raw comment HTML (sanitise before rendering). */
  html: string | null
}

export interface FeedSources {
  /** Version entries per task (empty / missing when tracking is off or the user cannot read them). */
  versions?: Record<string, VersionEntry[]>
  /** Comments per task — only for the tasks whose comments were fetched. */
  comments?: Record<string, Comment[]>
  /** ToDo-based historical assignees per task (optional). */
  history?: Record<string, string[]>
  /** Display name for a user id. */
  nameOf?: (id: string) => string
}

/** Which filter chip an event kind belongs to. */
export function filterOf(kind: FeedKind): Exclude<FeedFilter, 'all'> {
  switch (kind) {
    case 'comment':
    case 'meeting_note':
      return 'comments'
    case 'created':
    case 'completed':
    case 'completion':
    case 'status':
      return 'status'
    case 'change':
    case 'modified':
    case 'due_moved':
    default:
      return 'changes'
  }
}

/** Human label for a Task field name ("exp_end_date" → "Due date"). */
export function fieldLabel(field: string): string {
  const known = COLUMN_BY_KEY[field]?.label
  if (known) return known
  const text = field.replace(/_/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Display-ready Version value (values arrive display-formatted; booleans and empties are normalised). */
export function formatVersionValue(field: string, value: VersionValue): string {
  if (value === null || value === undefined || value === '') return 'none'
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (field === 'is_group' || field === 'is_milestone') return value === 1 || value === '1' ? 'yes' : 'no'
  const text = String(value)
  if (field === 'status') return STATUS_BY_VALUE[text as keyof typeof STATUS_BY_VALUE]?.label ?? text
  if (field === 'priority') return PRIORITY_BY_VALUE[text as keyof typeof PRIORITY_BY_VALUE]?.label ?? text
  if (field === 'description' || field === 'notes') return truncate(stripHtml(text), 60) || 'none'
  return text
}

/** Events from the Version log of one task: one event per entry, status changes flagged as `status`. */
export function versionEvents(task: Task, versions: VersionEntry[] | undefined): FeedEvent[] {
  const out: FeedEvent[] = []
  for (const v of versions ?? []) {
    const changes = (v.changed ?? []).filter(([field]) => field && field !== 'modified' && field !== 'modified_by')
    if (changes.length === 0) continue
    const status = changes.find(([field]) => field === 'status')
    const lines = changes.map(([field, from, to]) => `${fieldLabel(field)}: ${formatVersionValue(field, from)} → ${formatVersionValue(field, to)}`)
    const others = changes.filter(([field]) => field !== 'status').map(([field]) => fieldLabel(field))
    let summary: string
    if (status) {
      summary = `changed the status to ${formatVersionValue('status', status[2])}`
      if (others.length > 0) summary += ` and updated ${others.join(', ')}`
    } else {
      summary = `updated ${others.join(', ')}`
    }
    out.push({
      id: `version:${v.name}`,
      kind: status ? 'status' : 'change',
      at: v.creation,
      actor: v.owner || null,
      actorName: null,
      task,
      summary,
      detail: lines.join(' · '),
      html: null,
    })
  }
  return out
}

function lateText(daysLate: number | null): string {
  if (daysLate === null) return 'no due date'
  if (daysLate <= 0) return 'on time'
  return `${daysLate} ${daysLate === 1 ? 'day' : 'days'} late`
}

/** Events from the comments of one task; the app's structured comments are recognised via `classifyComment`. */
export function commentEvents(task: Task, comments: Comment[] | undefined, nameOf: (id: string) => string = (id) => id): FeedEvent[] {
  const out: FeedEvent[] = []
  for (const c of comments ?? []) {
    const base = { id: `comment:${c.name}`, at: c.creation, actor: c.comment_email || null, actorName: c.comment_by || null, task }
    if (c.comment_type !== 'Comment') {
      out.push({ ...base, kind: 'change', summary: c.comment_type.toLowerCase(), detail: stripHtml(c.content) || null, html: null })
      continue
    }
    const kind = classifyComment(c)
    switch (kind) {
      case 'completion': {
        const info = parseCompletionComment(c)
        const who = info ? (info.users.length > 0 ? info.users.map(nameOf) : info.names) : []
        const detail = info ? `${who.length > 0 ? `By ${who.join(', ')}` : 'Completed'}${info.date ? ` on ${formatLongDate(info.date)}` : ''} — ${lateText(info.daysLate)}` : stripHtml(c.content)
        out.push({ ...base, kind: 'completion', summary: 'completed the task', detail, html: null })
        break
      }
      case 'due_moved': {
        const info = parseDueMovedComment(c)
        let detail: string
        if (!info) detail = stripHtml(c.content)
        else if (!info.to) detail = `Removed the due date (was ${info.from ? formatLongDate(info.from) : 'none'})${info.reason ? ` — ${info.reason}` : ''}`
        else {
          const delta = `${info.days >= 0 ? '+' : '−'}${Math.abs(info.days)} ${Math.abs(info.days) === 1 ? 'day' : 'days'}`
          detail = `${info.from ? formatLongDate(info.from) : 'none'} → ${formatLongDate(info.to)} (${delta})${info.reason ? ` — ${info.reason}` : ''}`
        }
        out.push({ ...base, kind: 'due_moved', summary: info && !info.to ? 'removed the due date' : 'moved the due date', detail, html: null })
        break
      }
      case 'meeting_note': {
        const info = parseMeetingNoteComment(c)
        out.push({ ...base, kind: 'meeting_note', summary: `added a meeting note${info?.date ? ` (${formatLongDate(info.date)})` : ''}`, detail: info?.note ?? stripHtml(c.content), html: null })
        break
      }
      default:
        out.push({ ...base, kind: 'comment', summary: 'commented', detail: null, html: c.content })
    }
  }
  return out
}

/** Datetime for a Completed task: `modified` when it falls on the completion day, else midnight of `completed_on`. */
function completionDateTime(task: Task): string | null {
  const done = dateOnly(task.completed_on)
  if (!done) return null
  return dateOnly(task.modified) === done ? task.modified : `${done} 00:00:00`
}

/**
 * Lifecycle events derived from the task record itself. `completed` and
 * `modified` are skipped when a richer source (a completion comment, a
 * Version entry) already describes the same moment.
 */
export function taskEvents(task: Task, opts: { hasVersions: boolean; hasCompletionComment: boolean; history?: string[]; nameOf?: (id: string) => string }): FeedEvent[] {
  const nameOf = opts.nameOf ?? ((id: string) => id)
  const out: FeedEvent[] = []
  const people = opts.history && opts.history.length > 0 ? opts.history : task.assignees
  out.push({
    id: `created:${task.name}`,
    kind: 'created',
    at: task.creation,
    actor: task.owner || null,
    actorName: null,
    task,
    summary: 'created the task',
    detail: people.length > 0 ? `Assigned to ${people.map(nameOf).join(', ')}` : null,
    html: null,
  })
  if (task.status === 'Completed' && !opts.hasCompletionComment && !opts.hasVersions) {
    const at = completionDateTime(task)
    if (at) {
      out.push({ id: `completed:${task.name}`, kind: 'completed', at, actor: task.completed_by || null, actorName: null, task, summary: 'completed the task', detail: null, html: null })
    }
  }
  if (!opts.hasVersions && task.status !== 'Completed' && dateOnly(task.modified) !== dateOnly(task.creation)) {
    out.push({ id: `modified:${task.name}`, kind: 'modified', at: task.modified, actor: task.modified_by || null, actorName: null, task, summary: 'updated the task', detail: null, html: null })
  }
  return out
}

function hasCompletionComment(comments: Comment[] | undefined): boolean {
  return (comments ?? []).some((c) => c.comment_type === 'Comment' && classifyComment(c) === 'completion')
}

/** The whole feed, newest first (ties broken by task name for a stable order). */
export function buildFeed(tasks: Task[], sources: FeedSources = {}): FeedEvent[] {
  const nameOf = sources.nameOf ?? ((id: string) => id)
  const out: FeedEvent[] = []
  for (const t of tasks) {
    const versions = sources.versions?.[t.name]
    const comments = sources.comments?.[t.name]
    out.push(...taskEvents(t, { hasVersions: (versions?.length ?? 0) > 0, hasCompletionComment: hasCompletionComment(comments), history: sources.history?.[t.name], nameOf }))
    out.push(...versionEvents(t, versions))
    out.push(...commentEvents(t, comments, nameOf))
  }
  out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.task.name.localeCompare(b.task.name) || a.id.localeCompare(b.id)))
  return out
}

/** Chip + person filter. `person` is a user id, or null for everyone. */
export function applyFeedFilters(events: FeedEvent[], filter: FeedFilter, person: string | null): FeedEvent[] {
  return events.filter((e) => (filter === 'all' || filterOf(e.kind) === filter) && (!person || e.actor === person))
}

export interface FeedDay {
  /** `YYYY-MM-DD` */
  date: string
  label: string
  events: FeedEvent[]
}

export function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today'
  if (date === addDays(today, -1)) return 'Yesterday'
  return formatDate(date, date.slice(0, 4) === today.slice(0, 4) ? 'EEEE, d MMM' : 'EEEE, d MMM yyyy')
}

/** Group a (newest-first) feed by calendar day, preserving order. */
export function groupByDay(events: FeedEvent[], today: string): FeedDay[] {
  const out: FeedDay[] = []
  for (const e of events) {
    const date = dateOnly(e.at) ?? today
    const last = out[out.length - 1]
    if (last && last.date === date) last.events.push(e)
    else out.push({ date, label: dayLabel(date, today), events: [e] })
  }
  return out
}

/** "just now", "5m ago", "3h ago", "yesterday", "4d ago", else "12 Oct" / "12 Oct 2025". */
export function relativeTime(datetime: string, now: Date = new Date()): string {
  const d = parseDateTime(datetime)
  if (!d) return ''
  const seconds = Math.round((now.getTime() - d.getTime()) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days}d ago`
  return formatDate(datetime, d.getFullYear() === now.getFullYear() ? 'd MMM' : 'd MMM yyyy')
}
