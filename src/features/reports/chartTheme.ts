/**
 * Chart presentation presets shared by the reports and the dashboard. Axis,
 * grid and cursor colours are CSS tokens (they resolve inside SVG attributes,
 * so charts follow the theme); series colours are the literal status /
 * priority / brand hexes from `lib/colors` — never hard-coded greys.
 */
import { BRAND_HEX, STATUS_HEX } from '@/lib/colors'

export const AXIS_TICK = { fill: 'var(--color-text-3)', fontSize: 11 } as const
export const AXIS_LINE = { stroke: 'var(--color-border)' } as const
export const GRID_STROKE = 'var(--color-border)'
export const CURSOR_FILL = { fill: 'var(--color-bg-hover)' } as const
export const CURSOR_LINE = { stroke: 'var(--color-border-strong)', strokeDasharray: '3 3' } as const
export const REFERENCE_STROKE = 'var(--color-text-3)'

/** Series colours shared by the charts. */
export const SERIES = {
  brand: BRAND_HEX,
  onTime: STATUS_HEX.completed,
  late: STATUS_HEX.overdue,
  overdue: STATUS_HEX.overdue,
  open: STATUS_HEX.open,
  working: STATUS_HEX.working,
  review: STATUS_HEX.review,
  completed: STATUS_HEX.completed,
  cancelled: STATUS_HEX.cancelled,
} as const

/** Height for a horizontal bar chart with one row per category. */
export function barChartHeight(rows: number, rowHeight = 26, min = 120, max = 520): number {
  return Math.max(min, Math.min(max, rows * rowHeight + 44))
}

/** Shorten a display name for an axis ("Melvin Mathew" → "Melvin M."). */
export function shortName(full: string, max = 16): string {
  const parts = full.trim().split(/\s+/)
  if (parts.length > 1 && full.length > max) {
    const first = parts[0] ?? ''
    const last = parts[parts.length - 1] ?? ''
    return `${first} ${last.charAt(0)}.`
  }
  return full.length > max ? `${full.slice(0, max - 1)}…` : full
}
