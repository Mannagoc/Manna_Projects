import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type ProgressRingProps = Omit<ComponentProps<'div'>, 'children'> & {
  /** 0–100. */
  value: number
  /** Outer diameter in px. Default 20. */
  size?: number
  /** Default 2.5 (scaled for tiny rings). */
  strokeWidth?: number
  /** Any CSS colour; defaults to brand, green at 100%. */
  color?: string
  trackColor?: string
  /** Content in the centre (e.g. "42%"). */
  children?: ReactNode
  /** Show the rounded percentage in the centre (needs size ≥ 36). */
  showValue?: boolean
  label?: string
  'data-testid'?: string
}

/** SVG circular progress indicator. */
export function ProgressRing({
  value,
  size = 20,
  strokeWidth,
  color,
  trackColor = 'var(--color-border)',
  children,
  showValue,
  label = 'Progress',
  className,
  ...rest
}: ProgressRingProps) {
  const pct = Math.min(100, Math.max(0, value))
  const stroke = strokeWidth ?? Math.max(1.5, size / 8)
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - pct / 100)
  const fill = color ?? (pct >= 100 ? 'var(--color-status-completed)' : 'var(--color-brand)')
  const fontSize = Math.max(8, Math.round(size * 0.26))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
      {...rest}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={trackColor} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={fill}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-300"
        />
      </svg>
      {(children || showValue) && (
        <span className="absolute inset-0 flex items-center justify-center font-medium tnum text-text-2" style={{ fontSize }}>
          {children ?? `${Math.round(pct)}%`}
        </span>
      )}
    </div>
  )
}
