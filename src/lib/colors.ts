/**
 * Colour helpers.
 *
 * The hex values here mirror the tokens in `src/styles/globals.css` and are
 * the ONLY place in the app where raw hex colours live. Components should use
 * the `var(--color-…)` strings returned by `statusColor()` / `priorityColor()`
 * (theme-aware); charts, exports and SVG that need a literal colour use the
 * `*Hex` variants.
 */

export const STATUS_KEYS = ['open', 'working', 'review', 'overdue', 'completed', 'cancelled'] as const
export type StatusKey = (typeof STATUS_KEYS)[number]

export const PRIORITY_KEYS = ['urgent', 'high', 'medium', 'low'] as const
export type PriorityKey = (typeof PRIORITY_KEYS)[number]

export const BRAND_HEX = '#7b68ee'

export const STATUS_HEX: Record<StatusKey, string> = {
  open: '#87909e',
  working: '#4194f6',
  review: '#f9a825',
  overdue: '#e8384f',
  completed: '#6bc950',
  cancelled: '#b5bcc2',
}

export const PRIORITY_HEX: Record<PriorityKey, string> = {
  urgent: '#f50000',
  high: '#ffcc00',
  medium: '#6fddff',
  low: '#d8d8d8',
}

/** Human labels for the ERPNext Task.status values, keyed by token. */
export const STATUS_LABEL: Record<StatusKey, string> = {
  open: 'Open',
  working: 'Working',
  review: 'Pending Review',
  overdue: 'Overdue',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

export const PRIORITY_LABEL: Record<PriorityKey, string> = {
  urgent: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

/** Avatar / tag palette (12 hues; index chosen by hashing a seed). */
export const AVATAR_PALETTE = [
  '#7b68ee', // brand violet
  '#e8384f', // red
  '#f9a825', // amber
  '#4194f6', // blue
  '#6bc950', // green
  '#ff7a00', // orange
  '#0ab4a0', // teal
  '#e5469c', // pink
  '#8d5cf6', // purple
  '#2ea7e0', // sky
  '#b5542c', // brick
  '#5b7083', // slate
] as const

/** Map an ERPNext Task.status (any casing) to its token key. Unknown → 'open'. */
export function statusKey(status: string | null | undefined): StatusKey {
  switch ((status ?? '').trim().toLowerCase()) {
    case 'working':
      return 'working'
    case 'pending review':
    case 'review':
      return 'review'
    case 'overdue':
      return 'overdue'
    case 'completed':
      return 'completed'
    case 'cancelled':
    case 'canceled':
      return 'cancelled'
    default:
      return 'open'
  }
}

/** Theme-aware CSS colour for a status: `var(--color-status-<key>)`. */
export function statusColor(status: string | null | undefined): string {
  return `var(--color-status-${statusKey(status)})`
}

/** Literal hex for a status (charts, exports, canvas). */
export function statusHex(status: string | null | undefined): string {
  return STATUS_HEX[statusKey(status)]
}

/** Map an ERPNext Task.priority (any casing) to its token key. Unknown → 'medium'. */
export function priorityKey(priority: string | null | undefined): PriorityKey {
  switch ((priority ?? '').trim().toLowerCase()) {
    case 'urgent':
      return 'urgent'
    case 'high':
      return 'high'
    case 'low':
      return 'low'
    default:
      return 'medium'
  }
}

/** Theme-aware CSS colour for a priority: `var(--color-priority-<key>)`. */
export function priorityColor(priority: string | null | undefined): string {
  return `var(--color-priority-${priorityKey(priority)})`
}

/** Literal hex for a priority (charts, exports, canvas). */
export function priorityHex(priority: string | null | undefined): string {
  return PRIORITY_HEX[priorityKey(priority)]
}

/** Stable 32-bit FNV-1a hash (unsigned). */
export function hashString(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Deterministic palette index for a seed (email, tag name, …). */
export function paletteIndex(seed: string, size: number = AVATAR_PALETTE.length): number {
  if (size <= 0) return 0
  return hashString(seed.trim().toLowerCase()) % size
}

/** Deterministic avatar background colour (hex) for a seed. */
export function avatarColor(seed: string): string {
  return AVATAR_PALETTE[paletteIndex(seed)]
}

/** Deterministic tag colour (hex). Same palette as avatars. */
export function tagColor(tag: string): string {
  return avatarColor(tag)
}

export type Rgb = { r: number; g: number; b: number }

/** Parse `#rgb`, `#rrggbb` or `#rrggbbaa` (alpha ignored). Returns null when invalid. */
export function hexToRgb(hex: string): Rgb | null {
  const value = hex.trim().replace(/^#/, '')
  if (!/^[0-9a-f]{3}$|^[0-9a-f]{6}$|^[0-9a-f]{8}$/i.test(value)) return null
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value.slice(0, 6)
  const n = Number.parseInt(full, 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

/** `hexToRgba('#7b68ee', 0.2)` → `rgba(123, 104, 238, 0.2)`. Invalid input is returned unchanged. */
export function hexToRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex)
  if (!rgb) return hex
  const a = Math.min(1, Math.max(0, alpha))
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${a})`
}

/** WCAG relative luminance (0 = black, 1 = white). Invalid → 0. */
export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex)
  if (!rgb) return 0
  const lin = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b)
}

export const CONTRAST_LIGHT = '#ffffff'
export const CONTRAST_DARK = '#1f2128'

/** Readable text colour (white or near-black) for a given background hex. */
export function contrastText(hex: string): string {
  return relativeLuminance(hex) > 0.4 ? CONTRAST_DARK : CONTRAST_LIGHT
}

/**
 * Translucent tint of ANY css colour (hex, rgb(), var(--…)) for badge/chip
 * backgrounds: `color-mix(in srgb, <color> <percent>%, transparent)`.
 */
export function tint(color: string, percent = 15): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`
}
