import { createElement, isValidElement } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export type EmptyStateProps = Omit<ComponentProps<'div'>, 'title'> & {
  /** A lucide icon component (`Inbox`) or any element. */
  icon?: LucideIcon | ReactNode
  title: ReactNode
  description?: ReactNode
  /** Usually a <Button>. */
  action?: ReactNode
  size?: 'sm' | 'md'
  'data-testid'?: string
}

function renderIcon(icon: EmptyStateProps['icon'], className: string): ReactNode {
  if (!icon) return null
  if (isValidElement(icon)) return icon
  if (typeof icon === 'function' || (typeof icon === 'object' && icon !== null && 'render' in icon)) {
    return createElement(icon as LucideIcon, { className, strokeWidth: 1.5, 'aria-hidden': true })
  }
  return icon as ReactNode
}

/** Friendly empty view: icon, title, description, call to action. */
export function EmptyState({ icon, title, description, action, size = 'md', className, ...rest }: EmptyStateProps) {
  return (
    <div
      className={cn('flex flex-col items-center justify-center text-center', size === 'md' ? 'gap-2 px-6 py-12' : 'gap-1.5 px-4 py-6', className)}
      {...rest}
    >
      {icon && (
        <div
          className={cn(
            'mb-1 flex items-center justify-center rounded-full bg-bg-subtle text-text-3',
            size === 'md' ? 'size-12 [&_svg]:size-6' : 'size-9 [&_svg]:size-4',
          )}
        >
          {renderIcon(icon, size === 'md' ? 'size-6' : 'size-4')}
        </div>
      )}
      <p className={cn('font-semibold text-text', size === 'md' ? 'text-md' : 'text-sm')}>{title}</p>
      {description && <p className={cn('max-w-sm text-text-2', size === 'md' ? 'text-sm' : 'text-xs')}>{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
