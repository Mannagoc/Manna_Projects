/**
 * String-in / string-out date helpers over date-fns.
 *
 * Date fields are `YYYY-MM-DD`, Datetime fields are `YYYY-MM-DD HH:mm:ss`
 * (site time, Asia/Kolkata — never timezone-converted). Nothing here calls
 * `new Date('YYYY-MM-DD')` (which would parse as UTC); all parsing goes through
 * date-fns `parse` in local time.
 */
import {
  addDays as dfAddDays,
  addBusinessDays as dfAddBusinessDays,
  differenceInBusinessDays,
  differenceInCalendarDays,
  endOfWeek as dfEndOfWeek,
  format,
  isValid,
  isWeekend as dfIsWeekend,
  parse,
  startOfWeek as dfStartOfWeek,
  startOfMonth as dfStartOfMonth,
  endOfMonth as dfEndOfMonth,
} from 'date-fns'

export const DATE_FMT = 'yyyy-MM-dd'
export const DATETIME_FMT = 'yyyy-MM-dd HH:mm:ss'
export const TIME_FMT = 'HH:mm'
/** Monday, as in Indian business practice. */
export const WEEK_STARTS_ON = 1 as const

export type DateInput = string | null | undefined

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/

function clean(s: DateInput): string {
  return (s ?? '').trim()
}

/** Parse a Date (`YYYY-MM-DD`) or Datetime string → local midnight of that day. */
export function parseDate(s: DateInput): Date | null {
  const v = clean(s)
  if (!v) return null
  const m = DATETIME_RE.exec(v) ?? DATE_RE.exec(v)
  if (!m) return parseLoose(v)
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return isValid(d) && d.getMonth() === Number(m[2]) - 1 ? d : null
}

/** Parse a Datetime (or Date → midnight) string into a local Date. */
export function parseDateTime(s: DateInput): Date | null {
  const v = clean(s)
  if (!v) return null
  const m = DATETIME_RE.exec(v)
  if (!m) return parseDate(v)
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0))
  return isValid(d) && d.getMonth() === Number(m[2]) - 1 ? d : null
}

/** Lenient parser for values ERPNext formats for display (`24-10-2026`, `24-10-2026 00:00:00`, `10/24/2026`, `24 Oct 2026`, …). */
function parseLoose(v: string): Date | null {
  const candidates = [
    'dd-MM-yyyy HH:mm:ss',
    'dd-MM-yyyy',
    'dd/MM/yyyy HH:mm:ss',
    'dd/MM/yyyy',
    'dd.MM.yyyy HH:mm:ss',
    'dd.MM.yyyy',
    'MM-dd-yyyy HH:mm:ss',
    'MM-dd-yyyy',
    'MM/dd/yyyy HH:mm:ss',
    'MM/dd/yyyy',
    'yyyy/MM/dd HH:mm:ss',
    'yyyy/MM/dd',
    'd MMM yyyy HH:mm',
    'd MMM yyyy',
    'd MMMM yyyy',
    'MMM d, yyyy',
    'MMMM d, yyyy',
    'dd-MM-yyyy HH:mm',
    'yyyy-MM-dd HH:mm',
  ]
  const ref = new Date(2000, 0, 1)
  for (const fmt of candidates) {
    const d = parse(v, fmt, ref)
    if (isValid(d) && d.getFullYear() > 1900) return d
  }
  return null
}

/** Normalise any supported date representation to `YYYY-MM-DD` (null when unparseable). */
export function parseLooseDate(s: DateInput): string | null {
  const d = parseDate(s)
  return d ? toDateString(d) : null
}

/** Normalise any supported representation to `YYYY-MM-DD HH:mm:ss`. */
export function parseLooseDateTime(s: DateInput): string | null {
  const v = clean(s)
  if (!v) return null
  const d = DATETIME_RE.test(v) || DATE_RE.test(v) ? parseDateTime(v) : parseLoose(v)
  return d ? toDateTimeString(d) : null
}

export function toDateString(d: Date): string {
  return format(d, DATE_FMT)
}

export function toDateTimeString(d: Date): string {
  return format(d, DATETIME_FMT)
}

/** `YYYY-MM-DD` of the local clock. */
export function today(): string {
  return toDateString(new Date())
}

/** `YYYY-MM-DD HH:mm:ss` of the local clock. */
export function nowDateTime(): string {
  return toDateTimeString(new Date())
}

/** Format a Date/Datetime string; default pattern "24 Oct". Empty string for null/invalid. */
export function formatDate(s: DateInput, pattern = 'd MMM'): string {
  const d = parseDate(s)
  return d ? format(d, pattern) : ''
}

/** Format a Datetime string; default pattern "24 Oct, 14:30". */
export function formatDateTime(s: DateInput, pattern = 'd MMM, HH:mm'): string {
  const d = parseDateTime(s)
  return d ? format(d, pattern) : ''
}

/** "24 Oct" within the current year, "24 Oct 2025" otherwise; appends the time when it is not midnight. */
export function formatDateSmart(s: DateInput, todayStr: string = today(), withTime = true): string {
  const d = parseDateTime(s)
  if (!d) return ''
  const sameYear = toDateString(d).slice(0, 4) === todayStr.slice(0, 4)
  const base = format(d, sameYear ? 'd MMM' : 'd MMM yyyy')
  const t = withTime ? timePart(s) : null
  return t ? `${base}, ${t}` : base
}

/** Long form "18 Oct 2026" (used inside comments so they stay human-readable and parseable). */
export function formatLongDate(s: DateInput): string {
  return formatDate(s, 'd MMM yyyy')
}

/** Add calendar days to a Date or Datetime string (keeps the time component). */
export function addDays(s: string, n: number): string {
  const isDateTime = DATETIME_RE.test(s.trim())
  const d = parseDateTime(s)
  if (!d) return s
  const r = dfAddDays(d, n)
  return isDateTime ? toDateTimeString(r) : toDateString(r)
}

/** Add business days (Mon–Fri) to a date string. */
export function addBusinessDays(s: string, n: number): string {
  const d = parseDate(s)
  if (!d) return s
  return toDateString(dfAddBusinessDays(d, n))
}

/** Calendar days `a − b` (dates only; time ignored). 0 when either is missing. */
export function diffDays(a: DateInput, b: DateInput): number {
  const da = parseDate(a)
  const db = parseDate(b)
  if (!da || !db) return 0
  return differenceInCalendarDays(da, db)
}

/**
 * Business days `a − b` (weekends excluded, same sign convention as `diffDays`).
 * `businessDays('2026-10-19', '2026-10-16')` = 1 (Fri → Mon).
 */
export function businessDays(a: DateInput, b: DateInput): number {
  const da = parseDate(a)
  const db = parseDate(b)
  if (!da || !db) return 0
  return differenceInBusinessDays(da, db)
}

export function isWeekend(s: DateInput): boolean {
  const d = parseDate(s)
  return d ? dfIsWeekend(d) : false
}

export function startOfWeek(s: DateInput, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6 = WEEK_STARTS_ON): string {
  const d = parseDate(s) ?? new Date()
  return toDateString(dfStartOfWeek(d, { weekStartsOn }))
}

export function endOfWeek(s: DateInput, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6 = WEEK_STARTS_ON): string {
  const d = parseDate(s) ?? new Date()
  return toDateString(dfEndOfWeek(d, { weekStartsOn }))
}

export function startOfMonth(s: DateInput): string {
  const d = parseDate(s) ?? new Date()
  return toDateString(dfStartOfMonth(d))
}

export function endOfMonth(s: DateInput): string {
  const d = parseDate(s) ?? new Date()
  return toDateString(dfEndOfMonth(d))
}

export function isSameDay(a: DateInput, b: DateInput): boolean {
  const da = dateOnly(a)
  const db = dateOnly(b)
  return da !== null && da === db
}

/** `YYYY-MM-DD` part of a Date/Datetime string (null when empty/invalid). */
export function dateOnly(s: DateInput): string | null {
  const v = clean(s)
  if (!v) return null
  if (DATE_RE.test(v)) return v
  const m = DATETIME_RE.exec(v)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return parseLooseDate(v)
}

/** `HH:mm` of a Datetime string, or null when absent / midnight. */
export function timePart(s: DateInput): string | null {
  const v = clean(s)
  const m = DATETIME_RE.exec(v)
  if (!m) return null
  const t = `${m[4]}:${m[5]}`
  return t === '00:00' ? null : t
}

/** Build a Datetime string from a date and an optional `HH:mm` time (default 00:00:00). */
export function toDatetime(date: string, time?: string | null): string {
  const d = dateOnly(date)
  if (!d) return date
  const t = (time ?? '').trim()
  if (!t) return `${d} 00:00:00`
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t)
  if (!m) return `${d} 00:00:00`
  const hh = String(Number(m[1])).padStart(2, '0')
  return `${d} ${hh}:${m[2]}:${m[3] ?? '00'}`
}

/** "Today", "Tomorrow", "Yesterday", "in 3d", "3d overdue"; '' when no date. */
export function relativeLabel(s: DateInput, todayStr: string = today()): string {
  const d = dateOnly(s)
  if (!d) return ''
  const n = diffDays(d, todayStr)
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n === -1) return 'Yesterday'
  if (n > 1) return `in ${n}d`
  return `${-n}d overdue`
}

export function isToday(s: DateInput, todayStr: string = today()): boolean {
  return dateOnly(s) === todayStr
}

/** Date part strictly before today. */
export function isPast(s: DateInput, todayStr: string = today()): boolean {
  const d = dateOnly(s)
  return d !== null && d < todayStr
}

/** Date within [today, today + n] inclusive. */
export function isWithinNextDays(s: DateInput, n: number, todayStr: string = today()): boolean {
  const d = dateOnly(s)
  if (!d) return false
  const delta = diffDays(d, todayStr)
  return delta >= 0 && delta <= n
}

/** Inclusive list of `YYYY-MM-DD` strings from `from` to `to`. */
export function eachDay(from: string, to: string): string[] {
  const start = parseDate(from)
  const end = parseDate(to)
  if (!start || !end) return []
  const out: string[] = []
  let cur = start
  while (cur <= end) {
    out.push(toDateString(cur))
    cur = dfAddDays(cur, 1)
  }
  return out
}

/** String comparison works for ISO dates; handles nulls (nulls sort last). */
export function compareDates(a: DateInput, b: DateInput): number {
  const da = clean(a)
  const db = clean(b)
  if (!da && !db) return 0
  if (!da) return 1
  if (!db) return -1
  return da < db ? -1 : da > db ? 1 : 0
}

export function minDate(...values: DateInput[]): string | null {
  let best: string | null = null
  for (const v of values) {
    const d = dateOnly(v)
    if (d && (best === null || d < best)) best = d
  }
  return best
}

export function maxDate(...values: DateInput[]): string | null {
  let best: string | null = null
  for (const v of values) {
    const d = dateOnly(v)
    if (d && (best === null || d > best)) best = d
  }
  return best
}

/** Day-of-week short label ("Mon"). */
export function weekdayLabel(s: DateInput): string {
  return formatDate(s, 'EEE')
}

export function isDateString(s: unknown): s is string {
  return typeof s === 'string' && DATE_RE.test(s.trim())
}

export function isDateTimeString(s: unknown): s is string {
  return typeof s === 'string' && DATETIME_RE.test(s.trim())
}
