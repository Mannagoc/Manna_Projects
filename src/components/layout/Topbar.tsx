/**
 * Topbar — breadcrumb (Space / Project), view tabs and right-side tools.
 *
 * Props: `breadcrumb: BreadcrumbItem[]`, `tabs?` (usually `<ViewTabs>`),
 * `actions?` (right side, before the notifications bell), `showBell?` (default
 * true), `children?` (a second row, usually `<ViewToolbar>`).
 */
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { NotificationsBell } from './NotificationsBell'

export interface BreadcrumbItem {
  label: string
  to?: string
  icon?: ReactNode
  /** Colour swatch shown before the label (space / project colour). */
  color?: string
}

export interface TopbarProps {
  breadcrumb: BreadcrumbItem[]
  tabs?: ReactNode
  actions?: ReactNode
  showBell?: boolean
  children?: ReactNode
  className?: string
}

export function Topbar({ breadcrumb, tabs, actions, showBell = true, children, className }: TopbarProps) {
  return (
    <header className={cn('shrink-0 border-b border-border bg-bg', className)} data-no-print>
      <div className="flex h-topbar items-center gap-3 px-4">
        <nav aria-label="Breadcrumb" className="flex min-w-0 shrink-0 items-center gap-1 text-sm">
          {breadcrumb.map((item, i) => {
            const last = i === breadcrumb.length - 1
            const body = (
              <span className={cn('inline-flex min-w-0 items-center gap-1.5', last ? 'font-semibold text-text' : 'text-text-2')}>
                {item.color && <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: item.color }} aria-hidden="true" />}
                {item.icon && <span className="inline-flex shrink-0 [&_svg]:size-4">{item.icon}</span>}
                <span className={cn('truncate', last ? 'max-w-[320px]' : 'max-w-[180px]')}>{item.label}</span>
              </span>
            )
            return (
              <span key={`${item.label}-${i}`} className="inline-flex min-w-0 items-center gap-1">
                {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-text-3" aria-hidden="true" />}
                {item.to && !last ? (
                  <Link to={item.to} className="rounded-sm outline-none hover:text-text focus-visible:outline-2 focus-visible:outline-brand">
                    {body}
                  </Link>
                ) : (
                  <span aria-current={last ? 'page' : undefined}>{body}</span>
                )}
              </span>
            )
          })}
        </nav>
        {tabs && (
          <>
            <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
            <div className="flex min-w-0 flex-1 items-center overflow-x-auto scrollbar-none">{tabs}</div>
          </>
        )}
        <div className={cn('flex shrink-0 items-center gap-1', !tabs && 'ml-auto')}>
          {actions}
          {showBell && <NotificationsBell />}
        </div>
      </div>
      {children}
    </header>
  )
}

export default Topbar
