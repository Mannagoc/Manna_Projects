import * as SeparatorPrimitive from '@radix-ui/react-separator'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type SeparatorProps = ComponentProps<typeof SeparatorPrimitive.Root> & {
  /** Centred text ("or", a date) — horizontal only. */
  label?: ReactNode
  'data-testid'?: string
}

/** Visual divider. */
export function Separator({ orientation = 'horizontal', decorative = true, label, className, ...props }: SeparatorProps) {
  if (label && orientation === 'horizontal') {
    return (
      <div role={decorative ? undefined : 'separator'} className={cn('flex items-center gap-3 text-xs text-text-3', className)}>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        <span className="shrink-0">{label}</span>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>
    )
  }
  return (
    <SeparatorPrimitive.Root
      orientation={orientation}
      decorative={decorative}
      className={cn('shrink-0 bg-border', orientation === 'horizontal' ? 'h-px w-full' : 'h-full min-h-4 w-px self-stretch', className)}
      {...props}
    />
  )
}
