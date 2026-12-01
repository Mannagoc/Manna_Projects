import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { tint } from '@/lib/colors'

export type BadgeVariant = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'outline'

const variantClass: Record<BadgeVariant, string> = {
  neutral: 'bg-bg-hover text-text-2',
  brand: 'bg-brand-soft text-brand',
  success: 'bg-success/15 text-success-fg',
  warning: 'bg-warning/15 text-warning-fg',
  danger: 'bg-danger/12 text-danger-fg',
  info: 'bg-info/15 text-info-fg',
  outline: 'border border-border bg-transparent text-text-2',
}

export type BadgeProps = Omit<ComponentProps<'span'>, 'color'> & {
  variant?: BadgeVariant
  /**
   * Any CSS colour (prefer tokens: `statusColor('Working')` → `var(--color-status-working)`).
   * Renders a tinted background with the colour as text. Overrides `variant`.
   */
  color?: string
  /** Solid fill with white text (status pills). */
  solid?: boolean
  size?: 'xs' | 'sm'
  /** Leading dot in the badge colour. */
  dot?: boolean
  icon?: ReactNode
  'data-testid'?: string
}

/** Small label: counts, states, tags. */
export function Badge({ variant = 'neutral', color, solid, size = 'sm', dot, icon, className, style, children, ...rest }: BadgeProps) {
  const dynamicStyle = color
    ? solid
      ? { backgroundColor: color, color: 'var(--color-text-inverse)', ...style }
      : { backgroundColor: tint(color, 15), color, ...style }
    : style
  return (
    <span
      className={cn(
        'inline-flex max-w-full shrink-0 items-center gap-1 whitespace-nowrap rounded-sm font-medium leading-none',
        size === 'xs' ? 'h-4 px-1 text-2xs' : 'h-5 px-1.5 text-xs',
        !color && variantClass[variant],
        className,
      )}
      style={dynamicStyle}
      {...rest}
    >
      {dot && <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />}
      {icon && <span className="inline-flex shrink-0 [&_svg]:size-3">{icon}</span>}
      <span className="truncate">{children}</span>
    </span>
  )
}
