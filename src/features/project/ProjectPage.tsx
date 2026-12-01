/**
 * ProjectPage — `/project/:name/:view?` (default list). Loads the project and
 * its tasks through the queries layer; header with Space / Project
 * breadcrumb, status, progress, dates, members and a favourite star; view
 * tabs (Overview · List · Board · Calendar · Gantt · Table · Workload ·
 * Activity); the ViewToolbar for task views; ViewHost for the active view.
 *
 * Props: none (route element).
 */
import { CalendarDays, ChartBar, CircleAlert, FolderX, Star } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Project, ViewKind } from '@/domain/types'
import { DEFAULT_VIEW, GENERAL_SPACE, PROJECT_STATUS_BY_VALUE, PROJECT_VIEWS, colorForString, isViewKind } from '@/domain/constants'
import { formatDateSmart, today as todayFn } from '@/domain/dates'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { AvatarStack, Badge, Button, EmptyState, IconButton, ProgressRing, Skeleton, SkeletonRows, Tooltip } from '@/components/ui'
import { ReadOnlyBanner } from '@/components/layout/ReadOnlyBanner'
import { Topbar } from '@/components/layout/Topbar'
import { ViewTabs } from '@/components/layout/ViewTabs'
import { ViewToolbar } from '@/components/layout/ViewToolbar'
import { useTaskModal } from '@/components/task/useTaskModal'
import { useOpenNewTask } from '@/features/common/useOpenNewTask'
import { useTags } from '@/queries/useComments'
import { useProject, useProjects } from '@/queries/useProjects'
import { useProjectTasks } from '@/queries/useTasks'
import { useUsers } from '@/queries/useUsers'
import { useFavorites, useIsFavorite } from '@/store/favorites'
import { ViewHost } from './ViewHost'

/** Views that work on the task list and therefore get the filter/sort toolbar. */
const TOOLBAR_VIEWS: readonly ViewKind[] = ['list', 'board', 'calendar', 'gantt', 'table', 'workload']

export default function ProjectPage() {
  const { name = '', view: viewParam } = useParams()
  const view: ViewKind = isViewKind(viewParam) ? viewParam : DEFAULT_VIEW
  const navigate = useNavigate()
  const projectQ = useProject(name)
  const tasksQ = useProjectTasks(name)
  const { data: projects } = useProjects()
  const { data: users } = useUsers()
  const { data: tags } = useTags()
  const { open: openTask } = useTaskModal()
  const openNewTask = useOpenNewTask()
  const project = projectQ.data ?? null
  const { refetch } = tasksQ
  const onRefetch = useCallback(() => void refetch(), [refetch])
  const allProjects = useMemo(() => projects ?? (project ? [project] : []), [projects, project])

  if (projectQ.isLoading && !project) {
    return (
      <div className="flex min-h-0 flex-1 flex-col" aria-busy="true" data-testid="project-page-loading">
        <div className="flex h-topbar shrink-0 items-center gap-3 border-b border-border px-4">
          <Skeleton variant="text" width={90} />
          <Skeleton variant="text" width={200} />
          <Skeleton className="ml-auto" width={120} height={24} />
        </div>
        <div className="flex h-topbar shrink-0 items-center gap-4 border-b border-border px-4">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} variant="text" width={56} />
          ))}
        </div>
        <SkeletonRows rows={10} columns={4} className="px-1" />
      </div>
    )
  }

  if (!project) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <Topbar breadcrumb={[{ label: 'Projects' }, { label: name }]} />
        <EmptyState
          icon={projectQ.error ? CircleAlert : FolderX}
          title="Project not found"
          description={projectQ.error ? errorMessage(projectQ.error) : `${name} does not exist or you do not have access to it.`}
          action={
            <div className="flex gap-2">
              <Button onClick={() => void projectQ.refetch()}>Try again</Button>
              <Button variant="primary" onClick={() => navigate('/')}>
                Go home
              </Button>
            </div>
          }
          className="min-h-0 flex-1"
          data-testid="project-not-found"
        />
      </div>
    )
  }

  const space = project.project_type ?? GENERAL_SPACE
  const hrefFor = (v: ViewKind) => `/project/${encodeURIComponent(project.name)}/${v}`

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="project-page">
      <Topbar
        breadcrumb={[
          { label: space, to: `/space/${encodeURIComponent(space)}`, color: colorForString(space) },
          { label: project.project_name, color: colorForString(project.name) },
        ]}
        actions={<ProjectMeta project={project} />}
      >
        <div className="flex items-center border-t border-border px-2">
          <ViewTabs views={PROJECT_VIEWS} active={view} hrefFor={hrefFor} className="min-w-0 overflow-x-auto scrollbar-none" />
        </div>
        {TOOLBAR_VIEWS.includes(view) && (
          <ViewToolbar
            scope={project.name}
            users={users ?? []}
            projects={allProjects}
            tags={tags ?? []}
            onNewTask={() => openNewTask({ project: project.name, company: project.company })}
          />
        )}
      </Topbar>
      <ReadOnlyBanner />
      <div className="flex min-h-0 flex-1 flex-col">
        <ViewHost
          view={view}
          scope={project.name}
          tasks={tasksQ.data ?? []}
          project={project}
          projects={allProjects}
          isLoading={tasksQ.isLoading}
          error={tasksQ.error}
          onOpenTask={openTask}
          refetch={onRefetch}
        />
      </div>
    </div>
  )
}

/** Status · progress · dates · members · report link · favourite star. */
function ProjectMeta({ project }: { project: Project }) {
  const today = todayFn()
  const navigate = useNavigate()
  const favorite = useIsFavorite(project.name)
  const toggleFavorite = useFavorites((s) => s.toggle)
  const status = PROJECT_STATUS_BY_VALUE[project.status]
  const late = !!project.expected_end_date && project.expected_end_date < today && project.percent_complete < 100 && !status?.isClosed
  const pct = Math.round(project.percent_complete ?? 0)
  return (
    <div className="flex items-center gap-3 pr-1" data-testid="project-meta">
      {status && (
        <Badge color={status.color} dot data-testid="project-status">
          {status.label}
        </Badge>
      )}
      <Tooltip content={`${pct}% complete (${project.percent_complete_method})`}>
        <span className="inline-flex items-center gap-1.5 text-sm tnum text-text-2">
          <ProgressRing value={pct} size={18} strokeWidth={2.5} label="Project progress" />
          {pct}%
        </span>
      </Tooltip>
      {(project.expected_start_date || project.expected_end_date) && (
        <span className={cn('hidden items-center gap-1.5 text-sm tnum xl:inline-flex', late ? 'text-danger-fg' : 'text-text-2')} title={late ? 'Past the planned end date' : 'Planned dates'}>
          <CalendarDays className="size-3.5" aria-hidden="true" />
          {formatDateSmart(project.expected_start_date, today, false) || '…'} → {formatDateSmart(project.expected_end_date, today, false) || '…'}
        </span>
      )}
      {project.users.length > 0 && (
        <AvatarStack users={project.users.map((u) => ({ name: u.full_name || u.user, seed: u.user, src: u.image }))} max={4} size="xs" className="hidden lg:inline-flex" />
      )}
      <span className="h-5 w-px bg-border" aria-hidden="true" />
      <IconButton label="Project report" icon={<ChartBar />} size="sm" onClick={() => navigate(`/reports/project/${encodeURIComponent(project.name)}`)} />
      <IconButton
        label={favorite ? 'Remove from favorites' : 'Add to favorites'}
        icon={<Star className={cn(favorite && 'fill-warning text-warning')} />}
        size="sm"
        active={favorite}
        onClick={() => toggleFavorite(project.name)}
        data-testid="favorite-toggle"
      />
    </div>
  )
}
