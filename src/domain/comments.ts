/**
 * The app's own structured comment formats (ARCHITECTURE §6) and the
 * Frappe mention markup. Builders produce the HTML the adapters post;
 * parsers read it back (deadlines.ts relies on them when Versions are
 * unavailable).
 *
 * Formats (exact):
 *   ✅ Completed by <names> on <date> — <on time | N day(s) late | no due date>
 *   📅 Due date moved from <old> to <new> (+N days) by <PM> — <reason>
 *   📋 Daily meeting <date>: <note>
 *
 * Dates inside comments are written as `d MMM yyyy` (e.g. "18 Oct 2026"),
 * with ` HH:mm` appended when a due date carries a time.
 */
import type { Comment } from './types'
import { dateOnly, diffDays, formatLongDate, parseLooseDate, timePart } from './dates'
import { escapeHtml, stripHtml } from './format'

export const COMPLETION_PREFIX = '✅ Completed by'
export const DUE_MOVED_PREFIX = '📅 Due date moved'
export const DUE_REMOVED_PREFIX = '📅 Due date removed'
export const MEETING_NOTE_PREFIX = '📋 Daily meeting'

export interface NamedUser {
  /** User id (email). */
  name: string
  full_name: string
}

// ---------------------------------------------------------------------------
// Mentions
// ---------------------------------------------------------------------------

/** Frappe's mention markup: `<span class="mention" data-id="user@x">@Name</span>`. */
export function mentionHtml(user: NamedUser): string {
  return `<span class="mention" data-id="${escapeHtml(user.name)}">@${escapeHtml(user.full_name)}</span>`
}

/** A user reference that does NOT trigger a mention notification. */
export function userRefHtml(user: NamedUser): string {
  return `<span class="user-ref" data-user="${escapeHtml(user.name)}">${escapeHtml(user.full_name)}</span>`
}

const MENTION_RE = /<span[^>]*class="[^"]*\bmention\b[^"]*"[^>]*data-id="([^"]+)"[^>]*>/gi
const MENTION_RE_ALT = /<span[^>]*data-id="([^"]+)"[^>]*class="[^"]*\bmention\b[^"]*"[^>]*>/gi
const USER_REF_RE = /data-user="([^"]+)"/gi

/** User ids mentioned in a comment (`class="mention" data-id="…"`), de-duplicated. */
export function extractMentions(html: string | null | undefined): string[] {
  if (!html) return []
  const out: string[] = []
  for (const re of [MENTION_RE, MENTION_RE_ALT]) {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(html)) !== null) {
      const id = decodeEntities(m[1] ?? '')
      if (id && !out.includes(id)) out.push(id)
    }
  }
  return out
}

function extractUserRefs(html: string): string[] {
  const out: string[] = []
  USER_REF_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = USER_REF_RE.exec(html)) !== null) {
    const id = decodeEntities(m[1] ?? '')
    if (id && !out.includes(id)) out.push(id)
  }
  return out
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

// ---------------------------------------------------------------------------
// Dates inside comments
// ---------------------------------------------------------------------------

/** "18 Oct 2026" or "18 Oct 2026 14:30" when the datetime carries a time. */
export function commentDate(value: string | null | undefined): string {
  if (!value) return 'none'
  const base = formatLongDate(value)
  if (!base) return 'none'
  const t = timePart(value)
  return t ? `${base} ${t}` : base
}

const DATE_TOKEN = '(\\d{1,2} [A-Za-z]{3,9} \\d{4}(?: \\d{2}:\\d{2})?|none)'

function lateText(daysLate: number | null): string {
  if (daysLate === null) return 'no due date'
  if (daysLate <= 0) return 'on time'
  return `${daysLate} ${daysLate === 1 ? 'day' : 'days'} late`
}

// ---------------------------------------------------------------------------
// Completion comment
// ---------------------------------------------------------------------------

export interface CompletionInfo {
  /** User ids (from mention spans); may be empty when only names were found. */
  users: string[]
  /** Display names as written. */
  names: string[]
  /** `YYYY-MM-DD` */
  date: string | null
  /** 0 = on time; null = no due date. */
  daysLate: number | null
}

/** Build `✅ Completed by <names> on <date> — <on time | N day(s) late>`. */
export function completionComment(by: NamedUser[], date: string, daysLate: number | null): string {
  const names = by.length > 0 ? by.map(mentionHtml).join(', ') : 'unknown'
  return `<p>${COMPLETION_PREFIX} ${names} on ${commentDate(date)} — ${lateText(daysLate)}</p>`
}

export function isCompletionComment(c: Pick<Comment, 'content'>): boolean {
  return stripHtml(c.content).startsWith(COMPLETION_PREFIX)
}

const COMPLETION_RE = new RegExp(`^✅ Completed by (.+?) on ${DATE_TOKEN} [—-] (on time|(\\d+) days? late|no due date)`, 'i')

export function parseCompletionComment(c: Pick<Comment, 'content'>): CompletionInfo | null {
  const text = stripHtml(c.content)
  const m = COMPLETION_RE.exec(text)
  if (!m) return null
  const users = extractMentions(c.content)
  const namesRaw = (m[1] ?? '').replace(/@/g, '')
  const names = namesRaw
    .split(/,| and /)
    .map((s) => s.trim())
    .filter((s) => s && s !== 'unknown')
  const lateness = (m[3] ?? '').toLowerCase()
  const daysLate = lateness === 'no due date' ? null : lateness === 'on time' ? 0 : Number(m[4] ?? 0)
  return { users, names, date: m[2] && m[2] !== 'none' ? parseLooseDate(m[2]) : null, daysLate }
}

// ---------------------------------------------------------------------------
// Due date moved comment
// ---------------------------------------------------------------------------

export interface DueMoveInfo {
  /** `YYYY-MM-DD` or null (no previous due). */
  from: string | null
  /** `YYYY-MM-DD` or null (due removed). */
  to: string | null
  /** Signed calendar-day delta (`to − from`). */
  days: number
  /** User id (from the user-ref span) or display name. */
  by: string | null
  reason: string | null
}

/** Build `📅 Due date moved from <old> to <new> (+N days) by <PM> — <reason>`. */
export function dueMovedComment(
  from: string | null,
  to: string | null,
  by: NamedUser,
  reason?: string | null,
): string {
  const suffix = reason && reason.trim() ? ` — ${escapeHtml(reason.trim())}` : ''
  if (!to) {
    return `<p>${DUE_REMOVED_PREFIX} (was ${commentDate(from)}) by ${userRefHtml(by)}${suffix}</p>`
  }
  const days = from ? diffDays(dateOnly(to), dateOnly(from)) : 0
  const delta = `${days >= 0 ? '+' : '-'}${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'}`
  return `<p>${DUE_MOVED_PREFIX} from ${commentDate(from)} to ${commentDate(to)} (${delta}) by ${userRefHtml(by)}${suffix}</p>`
}

export function isDueMovedComment(c: Pick<Comment, 'content'>): boolean {
  const t = stripHtml(c.content)
  return t.startsWith(DUE_MOVED_PREFIX) || t.startsWith(DUE_REMOVED_PREFIX)
}

const DUE_MOVED_RE = new RegExp(
  `^📅 Due date moved from ${DATE_TOKEN} to ${DATE_TOKEN} \\(([+-]?\\d+) days?\\) by (.+?)(?: [—-] (.*))?$`,
  'i',
)
const DUE_REMOVED_RE = new RegExp(`^📅 Due date removed \\(was ${DATE_TOKEN}\\) by (.+?)(?: [—-] (.*))?$`, 'i')

export function parseDueMovedComment(c: Pick<Comment, 'content'>): DueMoveInfo | null {
  const text = stripHtml(c.content)
  const refs = extractUserRefs(c.content)
  const mentions = extractMentions(c.content)
  const byId = refs[0] ?? mentions[0] ?? null
  let m = DUE_MOVED_RE.exec(text)
  if (m) {
    const from = m[1] && m[1] !== 'none' ? parseLooseDate(m[1]) : null
    const to = m[2] && m[2] !== 'none' ? parseLooseDate(m[2]) : null
    const days = from && to ? diffDays(to, from) : Number(m[3] ?? 0)
    const byName = (m[4] ?? '').replace(/^@/, '').trim()
    const reason = (m[5] ?? '').trim()
    return { from, to, days, by: byId ?? (byName || null), reason: reason || null }
  }
  m = DUE_REMOVED_RE.exec(text)
  if (m) {
    const from = m[1] && m[1] !== 'none' ? parseLooseDate(m[1]) : null
    const byName = (m[2] ?? '').replace(/^@/, '').trim()
    const reason = (m[3] ?? '').trim()
    return { from, to: null, days: 0, by: byId ?? (byName || null), reason: reason || null }
  }
  return null
}

// ---------------------------------------------------------------------------
// Meeting note comment
// ---------------------------------------------------------------------------

export interface MeetingNoteInfo {
  /** `YYYY-MM-DD` */
  date: string | null
  /** Note text (HTML stripped). */
  note: string
}

/** Build `📋 Daily meeting <date>: <note>` (`noteHtml` is trusted HTML or escaped text). */
export function meetingNoteComment(date: string, noteHtml: string): string {
  return `<p>${MEETING_NOTE_PREFIX} ${commentDate(date)}: ${noteHtml}</p>`
}

const MEETING_NOTE_RE = new RegExp(`^📋 Daily meeting ${DATE_TOKEN}:\\s*(.*)$`, 'is')

export function isMeetingNoteComment(c: Pick<Comment, 'content'>): boolean {
  return stripHtml(c.content).startsWith(MEETING_NOTE_PREFIX)
}

export function parseMeetingNoteComment(c: Pick<Comment, 'content'>): MeetingNoteInfo | null {
  const m = MEETING_NOTE_RE.exec(stripHtml(c.content))
  if (!m) return null
  return { date: parseLooseDate(m[1]), note: (m[2] ?? '').trim() }
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

export type CommentKind = 'completion' | 'due_moved' | 'meeting_note' | 'comment'

export function classifyComment(c: Pick<Comment, 'content' | 'comment_type'>): CommentKind {
  if (c.comment_type !== 'Comment') return 'comment'
  const t = stripHtml(c.content)
  if (t.startsWith(COMPLETION_PREFIX)) return 'completion'
  if (t.startsWith(DUE_MOVED_PREFIX) || t.startsWith(DUE_REMOVED_PREFIX)) return 'due_moved'
  if (t.startsWith(MEETING_NOTE_PREFIX)) return 'meeting_note'
  return 'comment'
}

/** Plain-text comment → minimal HTML paragraph with mentions resolved from `@Full Name` is NOT attempted; callers pass HTML. */
export function textToHtml(text: string): string {
  return `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`
}
