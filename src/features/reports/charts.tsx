/**
 * Shared recharts components for the reports and the dashboard: a
 * token-styled tooltip, a status donut with its legend, a simple legend row
 * and a card wrapper (presets live in chartTheme.ts). Animations are off so
 * printed / cloned charts are always complete.
 */
import type { ReactNode } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip, type TooltipContentProps } from 'recharts'
import { percent } from '@/domain/format'
import { cn } from '@/lib/cn'
import { BRAND_HEX } from '@/lib/colors'
import { Card } from '@/components/ui'

// ---------------------------------------------------------------------------
// Tooltip
// ---------------------------------------------------------------------------

export type ChartTooltipProps = Partial<Pick<TooltipContentProps<number, string>, 'active' | 'payload' | 'label'>> & {
  /** Format a series value (receives the series name). */
  format?: (value: number, name: string) => string
  labelFormat?: (label: string | number) => string
  /** Append the sum of the visible series (stacked bars). */
  total?: boolean
}

function entryColor(p: { color?: string; payload?: unknown }): string {
  if (p.color) return p.color
  const fill = (p.payload as { fill?: unknown } | undefined)?.fill
  return typeof fill === 'string' ? fill : BRAND_HEX
}

/** Token-styled tooltip body: `<Tooltip content={<ChartTooltip format={…} />} />`. */
export function ChartTooltip({ active, payload, label, format, labelFormat, total }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null
  const rows = payload.filter((p) => p.value !== undefined && p.value !== null)
  if (rows.length === 0) return null
  const sum = rows.reduce((s, p) => s + Number(p.value ?? 0), 0)
  const fmt = (v: number, name: string) => (format ? format(v, name) : String(Math.round(v * 100) / 100))
  return (
    <div className="min-w-[140px] rounded-md border border-border bg-bg-elevated px-2.5 py-2 text-xs shadow-popover" role="status">
      {label !== undefined && label !== '' && <div className="mb-1 font-semibold text-text">{labelFormat ? labelFormat(label) : String(label)}</div>}
      <ul className="flex flex-col gap-0.5">
        {rows.map((p, i) => {
          const name = String(p.name ?? p.dataKey ?? '')
          return (
            <li key={`${name}-${i}`} className="flex items-center gap-2 text-text-2">
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: entryColor(p) }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <span className="tnum font-medium text-text">{fmt(Number(p.value), name)}</span>
            </li>
          )
        })}
      </ul>
      {total && rows.length > 1 && (
        <div className="mt-1 flex justify-between gap-3 border-t border-border pt-1 text-text-2">
          <span>Total</span>
          <span className="tnum font-medium text-text">{fmt(sum, 'total')}</span>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Donut
// ---------------------------------------------------------------------------

export interface DonutSlice {
  key: string
  label: string
  count: number
  color: string
}

export interface DonutProps {
  slices: DonutSlice[]
  /** Outer diameter in px. Default 160. */
  size?: number
  thickness?: number
  centerLabel?: string
  centerValue?: ReactNode
  /** Hide zero-count slices from the legend (default: keep them). */
  hideEmpty?: boolean
  className?: string
  'data-testid'?: string
}

/** Donut chart with a legend (label, count, share). Reads the same in both themes. */
export function Donut({ slices, size = 160, thickness = 22, centerLabel, centerValue, hideEmpty, className, 'data-testid': testId }: DonutProps) {
  const data = slices.filter((s) => s.count > 0)
  const total = slices.reduce((s, x) => s + x.count, 0)
  const legend = hideEmpty ? data : slices
  return (
    <div className={cn('flex flex-wrap items-center gap-5', className)} data-testid={testId}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        {total === 0 ? (
          <div className="absolute inset-0 rounded-full border-solid" style={{ borderWidth: thickness, borderColor: 'var(--color-bg-hover)' }} aria-hidden="true" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="count"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={size / 2 - thickness}
                outerRadius={size / 2}
                paddingAngle={data.length > 1 ? 2 : 0}
                stroke="none"
                isAnimationActive={false}
              >
                {data.map((s) => (
                  <Cell key={s.key} fill={s.color} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
            </PieChart>
          </ResponsiveContainer>
        )}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-semibold tnum leading-6 text-text">{centerValue ?? total}</span>
          {centerLabel && <span className="text-2xs uppercase tracking-wide text-text-3">{centerLabel}</span>}
        </div>
      </div>
      <ul className="flex min-w-[160px] flex-1 flex-col gap-1 text-sm" aria-label="Legend">
        {legend.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-text-2">{s.label}</span>
            <span className="tnum font-medium text-text">{s.count}</span>
            <span className="w-10 text-right text-xs tnum text-text-3">{percent(s.count, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Legend + card
// ---------------------------------------------------------------------------

export interface LegendItem {
  label: string
  color: string
  /** `line` draws a dash instead of a square. */
  shape?: 'square' | 'line'
}

export function ChartLegend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-2', className)} aria-label="Legend">
      {items.map((it) => (
        <li key={it.label} className="inline-flex items-center gap-1.5">
          <span className={cn('shrink-0', it.shape === 'line' ? 'h-0.5 w-3.5 rounded-full' : 'size-2.5 rounded-sm')} style={{ backgroundColor: it.color }} aria-hidden="true" />
          {it.label}
        </li>
      ))}
    </ul>
  )
}

export interface ChartCardProps {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  legend?: LegendItem[]
  children: ReactNode
  className?: string
  'data-testid'?: string
}

/** Card with a title row, an optional legend and the chart body. */
export function ChartCard({ title, description, action, legend, children, className, 'data-testid': testId }: ChartCardProps) {
  return (
    <Card padding="none" className={cn('avoid-break flex min-w-0 flex-col', className)} data-testid={testId}>
      <div className="flex items-start justify-between gap-3 px-4 pb-2 pt-3">
        <div className="min-w-0">
          <h3 className="text-md font-semibold leading-5 text-text">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-text-3">{description}</p>}
        </div>
        {action}
      </div>
      {legend && legend.length > 0 && <ChartLegend items={legend} className="px-4 pb-1" />}
      <div className="min-w-0 px-2 pb-3">{children}</div>
    </Card>
  )
}
