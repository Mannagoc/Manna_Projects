/**
 * EverythingPage — every task across projects (`/everything/:view?`):
 * Topbar with view tabs (List · Board · Calendar · Gantt · Table · Workload),
 * the shared ViewToolbar (scope "everything", project filter + column) and
 * ViewHost. Closed tasks are fetched only when the view shows them.
 *
 * Props: none (route element; `:view` defaults to list).
 */
import { Layers } from 'lucide-react'
import { useCallback } from 'react'
import { useParams } from 'react-router-dom'
import type { ViewKind } from '@/domain/types'
import { DEFAULT_VIEW, EVERYTHING_VIEWS } from '@/domain/constants'
import { ReadOnlyBanner } from '@/components/layout/ReadOnlyBanner'
import { Topbar } from '@/components/layout/Topbar'
import { ViewTabs } from '@/components/layout/ViewTabs'
import { ViewToolbar } from '@/components/layout/ViewToolbar'
import { useTaskModal } from '@/components/task/useTaskModal'
import { ViewHost } from '@/features/project/ViewHost'
import { useTags } from '@/queries/useComments'
import { useProjects } from '@/queries/useProjects'
import { useAllTasks } from '@/queries/useTasks'
import { useUsers } from '@/queries/useUsers'
import { EVERYTHING_SCOPE, useViewState } from '@/store/viewState'
import { useOpenNewTask } from '@/features/common/useOpenNewTask'

export default function EverythingPage() {
  const { view: viewParam } = useParams()
  const view: ViewKind = viewParam && EVERYTHING_VIEWS.includes(viewParam as ViewKind) ? (viewParam as ViewKind) : DEFAULT_VIEW
  const { state } = useViewState(EVERYTHING_SCOPE)
  const tasksQ = useAllTasks(state.showClosed)
  const { data: projects } = useProjects()
  const { data: users } = useUsers()
  const { data: tags } = useTags()
  const { open: openTask } = useTaskModal()
  const openNewTask = useOpenNewTask()
  const { refetch } = tasksQ
  const onRefetch = useCallback(() => void refetch(), [refetch])

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="everything-page">
      <Topbar breadcrumb={[{ label: 'Everything', icon: <Layers /> }]} tabs={<ViewTabs views={EVERYTHING_VIEWS} active={view} hrefFor={(v) => `/everything/${v}`} />}>
        <ViewToolbar scope={EVERYTHING_SCOPE} users={users ?? []} projects={projects ?? []} tags={tags ?? []} showProjectFilter onNewTask={() => openNewTask(null)} />
      </Topbar>
      <ReadOnlyBanner />
      <div className="flex min-h-0 flex-1 flex-col">
        <ViewHost
          view={view}
          scope={EVERYTHING_SCOPE}
          tasks={tasksQ.data ?? []}
          project={null}
          projects={projects ?? []}
          isLoading={tasksQ.isLoading}
          error={tasksQ.error}
          onOpenTask={openTask}
          refetch={onRefetch}
        />
      </div>
    </div>
  )
}
