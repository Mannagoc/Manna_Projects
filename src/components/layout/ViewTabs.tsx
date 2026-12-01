/**
 * ViewTabs — Overview (projects) · List · Board · Calendar · Gantt · Table ·
 * Workload · Activity as route links.
 *
 * Props: `views: readonly ViewKind[]`, `active: ViewKind`,
 * `hrefFor(view) => string`, `className?`.
 */
import { Activity, Calendar, ChartGantt, LayoutDashboard, List, SquareKanban, Table, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { ViewKind } from '@/domain/types'
import { cn } from '@/lib/cn'

export const VIEW_ICONS: Record<ViewKind, ReactNode> = {
  overview: <LayoutDashboard />,
  list: <List />,
  board: <SquareKanban />,
  calendar: <Calendar />,
  gantt: <ChartGantt />,
  table: <Table />,
  workload: <Users />,
  activity: <Activity />,
}

export const VIEW_LABELS: Record<ViewKind, string> = {
  overview: 'Overview',
  list: 'List',
  board: 'Board',
  calendar: 'Calendar',
  gantt: 'Gantt',
  table: 'Table',
  workload: 'Workload',
  activity: 'Activity',
}

export interface ViewTabsProps {
  views: readonly ViewKind[]
  active: ViewKind
  hrefFor: (view: ViewKind) => string
  className?: string
}

export function ViewTabs({ views, active, hrefFor, className }: ViewTabsProps) {
  return (
    <div role="tablist" aria-label="Views" className={cn('flex h-topbar items-end gap-0.5', className)}>
      {views.map((v) => {
        const isActive = v === active
        return (
          <Link
            key={v}
            to={hrefFor(v)}
            role="tab"
            aria-selected={isActive}
            data-state={isActive ? 'active' : 'inactive'}
            className={cn(
              'inline-flex h-topbar items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-sm font-medium outline-none transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand [&_svg]:size-4',
              isActive ? 'border-brand text-text' : 'border-transparent text-text-2 hover:text-text',
            )}
            data-testid={`view-tab-${v}`}
          >
            {VIEW_ICONS[v]}
            <span>{VIEW_LABELS[v]}</span>
          </Link>
        )
      })}
    </div>
  )
}

export default ViewTabs
