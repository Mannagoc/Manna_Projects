import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export type KbdProps = ComponentProps<'kbd'> & {
  /** Translucent style for use inside dark tooltips. */
  variant?: 'default' | 'tooltip'
  'data-testid'?: string
}

/** A single key cap. */
export function Kbd({ className, variant = 'default', ...rest }: KbdProps) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-sm px-1 font-sans text-2xs font-medium leading-none',
        variant === 'default' && 'border border-border bg-bg-subtle text-text-2 shadow-[inset_0_-1px_0_var(--color-border)]',
        variant === 'tooltip' && 'bg-white/15 text-tooltip-fg',
        className,
      )}
      {...rest}
    />
  )
}
