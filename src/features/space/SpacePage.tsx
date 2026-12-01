/**
 * SpacePage — `/space/:projectType`: the projects of one Space (ERPNext
 * Project Type; untyped projects live in "General") as cards with a progress
 * ring, status, planned dates, member avatars and open / overdue task counts.
 * Active · Closed · All filter; "New project" for editors.
 *
 * Props: none (route element).
 */
import { AlarmClock, CalendarDays, CircleAlert, FolderKanban, FolderPlus, ListTodo, Star } from 'lucide-react'
import { useMemo, useState, type KeyboardEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Project, Task } from '@/domain/types'
import { GENERAL_SPACE, PROJECT_STATUS_BY_VALUE, colorForString } from '@/domain/constants'
import { formatDateSmart, today as todayFn } from '@/domain/dates'
import { isOverdue } from '@/domain/deadlines'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { AvatarStack, Badge, Button, Card, EmptyState, IconButton, ProgressRing, SegmentedControl, Skeleton } from '@/components/ui'
import { Topbar } from '@/components/layout/Topbar'
import { useProjects, useSpaces } from '@/queries/useProjects'
import { useAllTasks } from '@/queries/useTasks'
import { useFavorites, useFavoriteNames } from '@/store/favorites'
import { useCanEdit } from '@/store/session'
import { useUi } from '@/store/ui'

type Filter = 'active' | 'closed' | 'all'

interface TaskCounts {
  open: number
  overdue: number
}

export default function SpacePage() {
  const { projectType = '' } = useParams()
  const navigate = useNavigate()
  const canEdit = useCanEdit()
  const openModal = useUi((s) => s.openModal)
  const { data: spaces } = useSpaces()
  const { data: projects, isLoading, error, refetch } = useProjects()
  const { data: openTasks } = useAllTasks(false)
  const [filter, setFilter] = useState<Filter>('active')
  const today = todayFn()

  const space = spaces?.find((s) => s.name === projectType)
  const color = space?.color ?? colorForString(projectType)
  const inSpace = useMemo(() => (projects ?? []).filter((p) => (p.project_type ?? GENERAL_SPACE) === projectType), [projects, projectType])
  const counts = useMemo(() => {
    const m = new Map<string, TaskCounts>()
    for (const t of openTasks ?? ([] as Task[])) {
      if (!t.project) continue
      const c = m.get(t.project) ?? { open: 0, overdue: 0 }
      c.open += 1
      if (isOverdue(t, today)) c.overdue += 1
      m.set(t.project, c)
    }
    return m
  }, [openTasks, today])
  const activeCount = inSpace.filter((p) => !PROJECT_STATUS_BY_VALUE[p.status]?.isClosed).length
  const shown = useMemo(() => {
    const list = inSpace.filter((p) => {
      const closed = PROJECT_STATUS_BY_VALUE[p.status]?.isClosed ?? false
      return filter === 'all' || (filter === 'closed' ? closed : !closed)
    })
    return list.sort((a, b) => a.project_name.localeCompare(b.project_name))
  }, [inSpace, filter])

  const newProject = () => openModal('newProject', { project_type: projectType === GENERAL_SPACE ? null : projectType })

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="space-page">
      <Topbar
        breadcrumb={[{ label: 'Spaces', icon: <FolderKanban /> }, { label: projectType, color }]}
        actions={
          canEdit ? (
            <Button size="sm" variant="primary" leftIcon={<FolderPlus />} onClick={newProject} data-testid="space-new-project">
              New project
            </Button>
          ) : undefined
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1320px] px-6 py-6">
          <header className="mb-5 flex flex-wrap items-center gap-4">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-lg font-semibold uppercase text-white shadow-sm" style={{ backgroundColor: color }} aria-hidden="true">
              {projectType.charAt(0)}
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-2xl font-semibold tracking-tight text-text">{projectType}</h1>
              <p className="text-sm text-text-2">
                {space?.description || (projectType === GENERAL_SPACE ? 'Projects without a project type.' : 'Projects of this type.')} · {activeCount} active of {inSpace.length}
              </p>
            </div>
            <SegmentedControl<Filter>
              aria-label="Show projects"
              value={filter}
              onValueChange={setFilter}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'closed', label: 'Closed' },
                { value: 'all', label: 'All' },
              ]}
            />
          </header>

          {isLoading && !projects ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} height={176} className="rounded-card" />
              ))}
            </div>
          ) : error && !projects ? (
            <EmptyState icon={CircleAlert} title="Projects could not load" description={errorMessage(error)} action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : shown.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              title={inSpace.length === 0 ? 'No projects in this space yet' : filter === 'closed' ? 'No closed projects' : 'No active projects'}
              description={inSpace.length === 0 ? (canEdit ? 'Create the first project for this space.' : 'Projects appear here once the Project Manager creates them.') : 'Switch the filter to see the others.'}
              action={
                canEdit && inSpace.length === 0 ? (
                  <Button variant="primary" leftIcon={<FolderPlus />} onClick={newProject}>
                    New project
                  </Button>
                ) : undefined
              }
              data-testid="space-empty"
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="project-cards">
              {shown.map((p) => (
                <ProjectCard key={p.name} project={p} counts={counts.get(p.name)} today={today} onOpen={() => navigate(`/project/${encodeURIComponent(p.name)}`)} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ProjectCard({ project: p, counts, today, onOpen }: { project: Project; counts: TaskCounts | undefined; today: string; onOpen: () => void }) {
  const favorites = useFavoriteNames()
  const toggleFavorite = useFavorites((s) => s.toggle)
  const favorite = favorites.includes(p.name)
  const status = PROJECT_STATUS_BY_VALUE[p.status]
  const pct = Math.round(p.percent_complete ?? 0)
  const late = !!p.expected_end_date && p.expected_end_date < today && pct < 100 && !status?.isClosed
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen()
    }
  }
  return (
    <Card interactive padding="none" onClick={onOpen} onKeyDown={onKeyDown} role="link" aria-label={`Open ${p.project_name}`} className="flex flex-col" data-testid={`project-card-${p.name}`}>
      <div className="flex items-start gap-3 p-4 pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorForString(p.name) }} aria-hidden="true" />
            <h3 className="truncate text-md font-semibold text-text" title={p.project_name}>
              {p.project_name}
            </h3>
          </div>
          <p className="mt-0.5 truncate pl-[18px] text-xs text-text-3">
            {p.name}
            {p.priority ? ` · ${p.priority} priority` : ''}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 pl-[18px]">
            {status && (
              <Badge color={status.color} dot size="sm">
                {status.label}
              </Badge>
            )}
            {(counts?.overdue ?? 0) > 0 && (
              <Badge variant="danger" icon={<AlarmClock />}>
                {counts?.overdue} overdue
              </Badge>
            )}
          </div>
        </div>
        <ProgressRing value={pct} size={48} strokeWidth={4} showValue label={`${p.project_name} progress`} />
      </div>
      <div className="mt-auto flex items-center gap-3 border-t border-border px-4 py-2.5 text-xs text-text-2">
        <span className={cn('inline-flex items-center gap-1.5 tnum', late && 'font-medium text-danger-fg')} title={late ? 'Past the planned end date' : 'Planned dates'}>
          <CalendarDays className="size-3.5" aria-hidden="true" />
          {p.expected_start_date || p.expected_end_date ? `${formatDateSmart(p.expected_start_date, today, false) || '…'} → ${formatDateSmart(p.expected_end_date, today, false) || '…'}` : 'No dates'}
        </span>
        <span className="inline-flex items-center gap-1 tnum">
          <ListTodo className="size-3.5" aria-hidden="true" />
          {counts?.open ?? 0} open
        </span>
        <span className="ml-auto flex items-center gap-1">
          {p.users.length > 0 ? (
            <AvatarStack users={p.users.map((u) => ({ name: u.full_name || u.user, seed: u.user, src: u.image }))} max={4} size="xs" />
          ) : (
            <span className="text-text-3">No members</span>
          )}
          <IconButton
            label={favorite ? 'Remove from favorites' : 'Add to favorites'}
            icon={<Star className={cn(favorite && 'fill-warning text-warning')} />}
            size="xs"
            onClick={(e) => {
              e.stopPropagation()
              toggleFavorite(p.name)
            }}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </span>
      </div>
    </Card>
  )
}
