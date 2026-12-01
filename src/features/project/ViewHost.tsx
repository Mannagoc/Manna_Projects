/**
 * ViewHost — maps a `ViewKind` to its component and passes the shared
 * `ViewProps` through. Pages (ProjectPage, EverythingPage) render this.
 *
 * Props: `view: ViewKind` + `ViewProps` (scope, tasks, project, projects,
 * isLoading, error, onOpenTask, refetch).
 */
import type { ViewKind } from '@/domain/types'
import type { ViewProps } from './viewTypes'
import ActivityView from './views/ActivityView'
import BoardView from './views/BoardView'
import CalendarView from './views/CalendarView'
import GanttView from './views/GanttView'
import ListView from './views/ListView'
import OverviewView from './views/OverviewView'
import TableView from './views/TableView'
import WorkloadView from './views/WorkloadView'

export interface ViewHostProps extends ViewProps {
  view: ViewKind
}

export function ViewHost({ view, ...props }: ViewHostProps) {
  switch (view) {
    case 'overview':
      return <OverviewView {...props} />
    case 'board':
      return <BoardView {...props} />
    case 'calendar':
      return <CalendarView {...props} />
    case 'gantt':
      return <GanttView {...props} />
    case 'table':
      return <TableView {...props} />
    case 'workload':
      return <WorkloadView {...props} />
    case 'activity':
      return <ActivityView {...props} />
    case 'list':
    default:
      return <ListView {...props} />
  }
}

export default ViewHost
