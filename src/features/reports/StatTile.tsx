/**
 * StatTile — a KPI tile: big number, label, optional hint line and a tone
 * (danger / warning / success / info / neutral). Optional `delta` renders a
 * small "+3 vs last month" line; `onClick` makes the tile a button.
 *
 * Props: `label`, `value`, `hint?`, `tone?`, `icon?`, `delta?: { value: number; label: string; invert?: boolean }`,
 * `loading?`, `onClick?`, `className?`, `data-testid?`.
 */
import { TrendingDown, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Skeleton } from '@/components/ui'

export type StatTone = 'danger' | 'warning' | 'success' | 'info' | 'brand' | 'neutral'

export interface StatDelta {
  /** Change versus the comparison period (same unit as `value`). */
  value: number
  label: string
  /** Lower is better (overdue, late days): a drop renders green. */
  invert?: boolean
  /** Format the delta number (default: signed integer). */
  format?: (n: number) => string
}

export interface StatTileProps {
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
  tone?: StatTone
  icon?: ReactNode
  delta?: StatDelta | null
  loading?: boolean
  onClick?: () => void
  className?: string
  'data-testid'?: string
}

const toneClass: Record<StatTone, string> = {
  danger: 'text-danger-fg',
  warning: 'text-warning-fg',
  success: 'text-success-fg',
  info: 'text-info-fg',
  brand: 'text-brand',
  neutral: 'text-text',
}

function DeltaLine({ delta }: { delta: StatDelta }) {
  if (delta.value === 0) return <span className="text-xs text-text-3">No change {delta.label}</span>
  const good = delta.invert ? delta.value < 0 : delta.value > 0
  const text = delta.format ? delta.format(delta.value) : `${delta.value > 0 ? '+' : '−'}${Math.abs(delta.value)}`
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs tnum', good ? 'text-success-fg' : 'text-danger-fg')}>
      {delta.value > 0 ? <TrendingUp className="size-3" aria-hidden="true" /> : <TrendingDown className="size-3" aria-hidden="true" />}
      {text} <span className="text-text-3">{delta.label}</span>
    </span>
  )
}

export function StatTile({ label, value, hint, tone = 'neutral', icon, delta, loading, onClick, className, 'data-testid': testId }: StatTileProps) {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-xs text-text-3 [&_svg]:size-3.5">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      <span className={cn('mt-0.5 text-2xl font-semibold tnum leading-7', toneClass[tone])}>
        {loading ? <Skeleton width={48} height={24} className="inline-block align-middle" /> : value}
      </span>
      {hint && <span className="mt-0.5 truncate text-xs text-text-2">{hint}</span>}
      {delta && !loading && (
        <span className="mt-0.5">
          <DeltaLine delta={delta} />
        </span>
      )}
    </>
  )
  const cls = cn('avoid-break flex min-w-0 flex-col rounded-card border border-border bg-bg-elevated px-4 py-3 text-left shadow-card', className)
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, 'transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-brand')} data-testid={testId}>
      {body}
    </button>
  ) : (
    <div className={cls} data-testid={testId}>
      {body}
    </div>
  )
}

export default StatTile
