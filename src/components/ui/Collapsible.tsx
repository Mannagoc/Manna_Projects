import { ChevronRight } from 'lucide-react'
import { useId, useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type CollapsibleProps = Omit<ComponentProps<'div'>, 'title'> & {
  title: ReactNode
  /** Controlled open state. */
  open?: boolean
  /** Default true. */
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  /** Rendered right of the title inside the header (not inside the toggle button). */
  actions?: ReactNode
  /** Count badge after the title. */
  count?: number | string
  icon?: ReactNode
  /** Unmount children when closed. Default false (content is hidden). */
  unmountOnClose?: boolean
  headerClassName?: string
  contentClassName?: string
  /** Accent colour for the title (e.g. a status token var). */
  color?: string
  'data-testid'?: string
}

/** Section with a chevron header; keyboard accessible (button with aria-expanded). */
export function Collapsible({
  title,
  open: openProp,
  defaultOpen = true,
  onOpenChange,
  actions,
  count,
  icon,
  unmountOnClose = false,
  className,
  headerClassName,
  contentClassName,
  color,
  children,
  ...rest
}: CollapsibleProps) {
  const [openState, setOpenState] = useState(defaultOpen)
  const open = openProp ?? openState
  const id = useId()

  const toggle = () => {
    const next = !open
    if (openProp === undefined) setOpenState(next)
    onOpenChange?.(next)
  }

  return (
    <div className={cn('flex flex-col', className)} data-state={open ? 'open' : 'closed'} {...rest}>
      <div className={cn('flex h-row-sm items-center gap-1 pr-1', headerClassName)}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-content`}
          onClick={toggle}
          className={cn(
            'inline-flex h-7 min-w-0 items-center gap-1.5 rounded-control px-1.5 text-sm font-semibold text-text outline-none',
            'hover:bg-bg-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
          )}
          style={color ? { color } : undefined}
        >
          <ChevronRight className={cn('size-3.5 shrink-0 text-text-3 transition-transform duration-150', open && 'rotate-90')} aria-hidden="true" />
          {icon && <span className="inline-flex shrink-0 [&_svg]:size-4">{icon}</span>}
          <span className="truncate">{title}</span>
          {count !== undefined && <span className="ml-0.5 text-xs font-medium text-text-3">{count}</span>}
        </button>
        {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
      </div>
      <div id={`${id}-content`} role="region" hidden={!open} className={cn(contentClassName)}>
        {open || !unmountOnClose ? children : null}
      </div>
    </div>
  )
}
