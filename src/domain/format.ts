/** Small, pure presentation helpers (no React, no dates — see dates.ts). */

/** 1.5 → "1h 30m", 0.25 → "15m", 8 → "8h", 0 → "0h". */
export function formatHours(hours: number | null | undefined, opts: { zero?: string } = {}): string {
  const h = Number(hours ?? 0)
  if (!Number.isFinite(h) || h === 0) return opts.zero ?? '0h'
  const sign = h < 0 ? '-' : ''
  const totalMinutes = Math.round(Math.abs(h) * 60)
  const hh = Math.floor(totalMinutes / 60)
  const mm = totalMinutes % 60
  if (hh === 0) return `${sign}${mm}m`
  if (mm === 0) return `${sign}${hh}h`
  return `${sign}${hh}h ${mm}m`
}

/** "Melvin Mathew" → "MM", "priya" → "P", "" → "?". */
export function initials(fullName: string | null | undefined, max = 2): string {
  const parts = (fullName ?? '')
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return (parts[0] ?? '').charAt(0).toUpperCase()
  return parts
    .slice(0, max)
    .map((p) => p.charAt(0).toUpperCase())
    .join('')
}

/**
 * Percent formatting.
 *  - `percent(45.6)` → "46%" (value already 0..100)
 *  - `percent(3, 8)` → "38%" (part of total; "0%" when total is 0)
 */
export function percent(value: number, total?: number, digits = 0): string {
  let v = value
  if (total !== undefined) {
    v = total > 0 ? (value / total) * 100 : 0
  }
  if (!Number.isFinite(v)) v = 0
  return `${v.toFixed(digits)}%`
}

/** `pluralize(3, 'day')` → "3 days"; `pluralize(1, 'day')` → "1 day"; `pluralize(2, 'person', 'people')`. */
export function pluralize(n: number, singular: string, plural?: string, opts: { withCount?: boolean } = {}): string {
  const word = n === 1 ? singular : (plural ?? `${singular}s`)
  return opts.withCount === false ? word : `${n} ${word}`
}

/** "1 day late" / "3 days late". */
export function daysLabel(n: number): string {
  return pluralize(n, 'day')
}

/** Truncate with an ellipsis. */
export function truncate(s: string, max = 60): string {
  if (s.length <= max) return s
  return `${s.slice(0, Math.max(0, max - 1)).trimEnd()}…`
}

/** Strip HTML tags and decode a handful of entities (for previews / search). */
export function stripHtml(html: string | null | undefined): string {
  if (!html) return ''
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Join names ClickUp-style: "A", "A and B", "A, B and C". */
export function joinNames(names: string[]): string {
  if (names.length === 0) return ''
  if (names.length === 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** Bytes → "12 KB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let i = 0
  let v = bytes
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${i === 0 ? v : v.toFixed(1)} ${units[i]}`
}

/** Compact number: 1200 → "1.2k". */
export function compactNumber(n: number): string {
  if (Math.abs(n) < 1000) return String(n)
  return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
}
