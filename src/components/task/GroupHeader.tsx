/**
 * GroupHeader — ClickUp-style collapsible list group header: coloured label
 * pill, count, chevron, hover "+ Add task" (editors).
 *
 * Props: `label`, `color` (CSS colour | null), `count`, `open`, `onToggle()`,
 * `onAdd?()` (hidden when absent), `children?` (right side), `className?`,
 * `style?` (e.g. `{ top: 32 }` to stick below a column header).
 */
import { ChevronRight, Plus } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui'

export interface GroupHeaderProps {
  label: string
  color: string | null
  count: number
  open: boolean
  onToggle: () => void
  onAdd?: () => void
  children?: ReactNode
  className?: string
  style?: CSSProperties
}

export function GroupHeader({ label, color, count, open, onToggle, onAdd, children, className, style }: GroupHeaderProps) {
  const fill = color ?? 'var(--color-text-3)'
  return (
    <div className={cn('group/header sticky top-0 z-10 flex h-row-sm items-center gap-2 bg-bg px-2', className)} style={style} data-testid="group-header">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`}
        onClick={onToggle}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-text-3 hover:bg-bg-hover hover:text-text"
      >
        <ChevronRight className={cn('size-3.5 transition-transform duration-150', open && 'rotate-90')} />
      </button>
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex h-5 max-w-[260px] items-center rounded-sm px-2 text-xs font-semibold uppercase tracking-wide text-white"
        style={{ backgroundColor: fill }}
      >
        <span className="truncate">{label}</span>
      </button>
      <span className="text-xs tnum text-text-3" aria-label={`${count} tasks`}>
        {count}
      </span>
      {onAdd && (
        <Button size="xs" variant="ghost" leftIcon={<Plus />} onClick={onAdd} className="opacity-0 transition-opacity group-hover/header:opacity-100 focus-visible:opacity-100" data-testid="group-add-task">
          Add task
        </Button>
      )}
      {children && <div className="ml-auto flex items-center gap-1">{children}</div>}
    </div>
  )
}

export default GroupHeader
