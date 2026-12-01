import type { ComponentProps, CSSProperties } from 'react'
import { cn } from '@/lib/cn'

export type SkeletonProps = Omit<ComponentProps<'div'>, 'children'> & {
  variant?: 'rect' | 'text' | 'circle'
  width?: number | string
  height?: number | string
  'data-testid'?: string
}

/** Shimmering placeholder block. */
export function Skeleton({ variant = 'rect', width, height, className, style, ...rest }: SkeletonProps) {
  const dims: CSSProperties = { width, height, ...style }
  return (
    <div
      aria-hidden="true"
      className={cn(
        'skeleton-surface shrink-0',
        variant === 'circle' && 'rounded-full',
        variant === 'text' && 'h-3.5 rounded-sm',
        variant === 'rect' && 'rounded-md',
        className,
      )}
      style={dims}
      {...rest}
    />
  )
}

export type SkeletonRowsProps = Omit<ComponentProps<'div'>, 'children'> & {
  /** Default 6. */
  rows?: number
  /** Trailing columns per row. Default 3. */
  columns?: number
  /** Row height in px. Default 36 (list row). */
  rowHeight?: number
  /** Leading avatar circle. Default true. */
  avatar?: boolean
  'data-testid'?: string
}

const titleWidths = ['55%', '40%', '65%', '35%', '50%', '45%', '60%', '38%']

/** Placeholder for list/table rows while loading. */
export function SkeletonRows({ rows = 6, columns = 3, rowHeight = 36, avatar = true, className, ...rest }: SkeletonRowsProps) {
  return (
    <div role="status" aria-label="Loading" aria-busy="true" className={cn('flex flex-col', className)} {...rest}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-border px-3" style={{ height: rowHeight }}>
          {avatar && <Skeleton variant="circle" width={16} height={16} />}
          <Skeleton variant="text" width={titleWidths[i % titleWidths.length]} className="max-w-[360px]" />
          <div className="ml-auto flex items-center gap-4">
            {Array.from({ length: columns }, (_, c) => (
              <Skeleton key={c} variant="text" width={c === 0 ? 56 : 72} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
