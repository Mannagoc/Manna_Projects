import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export type ProgressBarProps = Omit<ComponentProps<'div'>, 'children'> & {
  /** 0–max. */
  value: number
  max?: number
  size?: 'xs' | 'sm' | 'md'
  /** Fill colour (any CSS colour; defaults to brand, green at 100%). */
  color?: string
  /** Show "42%" to the right. */
  showValue?: boolean
  /** Animated stripe when the amount is unknown. */
  indeterminate?: boolean
  /** Accessible name. Default "Progress". */
  label?: string
  'data-testid'?: string
}

const heightClass = { xs: 'h-1', sm: 'h-1.5', md: 'h-2' }

/** Horizontal progress bar. */
export function ProgressBar({ value, max = 100, size = 'sm', color, showValue, indeterminate, label = 'Progress', className, ...rest }: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const fill = color ?? (pct >= 100 ? 'var(--color-status-completed)' : 'var(--color-brand)')
  return (
    <div className={cn('flex items-center gap-2', className)} {...rest}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={indeterminate ? undefined : Math.round(value)}
        aria-valuetext={indeterminate ? 'Loading' : `${Math.round(pct)}%`}
        className={cn('relative w-full min-w-6 flex-1 overflow-hidden rounded-full bg-bg-hover', heightClass[size])}
      >
        {indeterminate ? (
          <div className="absolute inset-y-0 left-0 w-1/3 animate-indeterminate rounded-full" style={{ backgroundColor: fill }} />
        ) : (
          <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${pct}%`, backgroundColor: fill }} />
        )}
      </div>
      {showValue && !indeterminate && <span className="w-8 shrink-0 text-right text-xs tnum text-text-2">{Math.round(pct)}%</span>}
    </div>
  )
}
