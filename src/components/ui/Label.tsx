import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export type LabelProps = ComponentProps<'label'> & {
  /** Appends a red asterisk. */
  required?: boolean
  'data-testid'?: string
}

/** Form field label. */
export function Label({ className, required, children, ...rest }: LabelProps) {
  return (
    <label className={cn('block text-sm font-medium text-text-2', className)} {...rest}>
      {children}
      {required && (
        <span className="ml-0.5 text-danger" aria-hidden="true">
          *
        </span>
      )}
    </label>
  )
}
