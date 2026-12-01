import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export type CardProps = ComponentProps<'div'> & {
  padding?: 'none' | 'sm' | 'md' | 'lg'
  /** Hover/focus affordance for clickable cards (adds tabIndex 0). */
  interactive?: boolean
  selected?: boolean
  'data-testid'?: string
}

const paddingClass = { none: '', sm: 'p-3', md: 'p-4', lg: 'p-5' }

/** Bordered surface for widgets and project cards. */
export function Card({ padding = 'md', interactive, selected, className, tabIndex, ...props }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-card border border-border bg-bg-elevated text-text shadow-card',
        paddingClass[padding],
        interactive &&
          'cursor-pointer transition-[border-color,box-shadow] duration-100 hover:border-border-strong hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
        selected && 'border-brand ring-2 ring-brand/20',
        className,
      )}
      tabIndex={interactive ? (tabIndex ?? 0) : tabIndex}
      data-selected={selected ? 'true' : undefined}
      {...props}
    />
  )
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('mb-3 flex items-start justify-between gap-3', className)} {...props} />
}

export function CardTitle({ className, ...props }: ComponentProps<'h3'>) {
  return <h3 className={cn('text-base font-semibold leading-5 text-text', className)} {...props} />
}

export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('mt-0.5 text-sm text-text-2', className)} {...props} />
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('text-sm', className)} {...props} />
}

export function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('mt-3 flex items-center gap-2 border-t border-border pt-3', className)} {...props} />
}
