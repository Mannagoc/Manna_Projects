/**
 * OverviewView — the project dashboard (project scope only): a header card
 * (space, status, name, progress ring + method, planned dates — red when
 * late —, members, priority, company), the notes (sanitised HTML; editors
 * get the Tiptap `NotesEditor`, saved through `useUpdateProject`), widgets
 * (tasks-by-status donut, overdue, upcoming deadlines, recent activity,
 * members, schedule) and the "Complete project" CTA, which is enabled only
 * when every task is Completed/Cancelled and opens the completion report —
 * the project status itself is derived by ERPNext (ARCHITECTURE §14.4).
 *
 * Props: `ViewProps`. Default export is stable for ViewHost.
 */
import { Building2, CalendarDays, ChartPie, CircleAlert, CircleCheck, Clock, Flag, LayoutDashboard, Pencil, TriangleAlert, Users } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Cell, Pie, PieChart, Tooltip as ChartTooltip } from 'recharts'
import { toast } from 'sonner'
import type { AppUser, Project, Task } from '@/domain/types'
import { GENERAL_SPACE, PROJECT_STATUS_BY_VALUE, colorForString } from '@/domain/constants'
import { dateOnly, formatDateSmart, relativeLabel, today as todayFn } from '@/domain/dates'
import { formatHours, percent, pluralize } from '@/domain/format'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { sanitize } from '@/lib/html'
import { Avatar, AvatarStack, Badge, Button, Card, CardHeader, CardTitle, EmptyState, KeyValue, ProgressBar, ProgressRing, Skeleton, Tooltip, useConfirm } from '@/components/ui'
import { StatusPill } from '@/components/pickers'
import { useUpdateProject } from '@/queries/mutations'
import { useUserMap } from '@/queries/useUsers'
import { useCanEdit } from '@/store/session'
import type { ViewProps } from '../viewTypes'
import { relativeTime } from './activity/feed'
import { NotesEditor } from './overview/NotesEditor'
import { memberStats, overdueTasks, recentTasks, scheduleSummary, statusBreakdown, taskCounts, upcomingTasks } from './overview/overviewStats'

const UPCOMING_DAYS = 7
const RECENT_COUNT = 10

export default function OverviewView({ tasks, project, isLoading, error, onOpenTask, refetch }: ViewProps) {
  const today = todayFn()
  const canEdit = useCanEdit()
  const users = useUserMap()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const update = useUpdateProject()
  const [editingNotes, setEditingNotes] = useState(false)

  const counts = useMemo(() => taskCounts(tasks, today), [tasks, today])
  const slices = useMemo(() => statusBreakdown(tasks), [tasks])
  const overdue = useMemo(() => overdueTasks(tasks, today), [tasks, today])
  const upcoming = useMemo(() => upcomingTasks(tasks, today, UPCOMING_DAYS), [tasks, today])
  const recent = useMemo(() => recentTasks(tasks, RECENT_COUNT), [tasks])
  const members = useMemo(() => (project ? memberStats(tasks, project.memberIds, today) : []), [tasks, project, today])
  const schedule = useMemo(() => (project ? scheduleSummary(project, today) : null), [project, today])

  if (!project) {
    return <EmptyState icon={LayoutDashboard} title="Overview needs a project" description="Open a project to see its overview." className="min-h-0 flex-1" data-testid="overview-view-no-project" />
  }
  if (error && tasks.length === 0 && !isLoading) {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Tasks could not load"
        description={errorMessage(error)}
        action={refetch ? <Button onClick={() => refetch()}>Try again</Button> : undefined}
        className="min-h-0 flex-1"
        data-testid="overview-view-error"
      />
    )
  }

  const nameOf = (id: string) => users.get(id)?.full_name ?? project.users.find((u) => u.user === id)?.full_name ?? id
  const status = PROJECT_STATUS_BY_VALUE[project.status]
  const space = project.project_type ?? GENERAL_SPACE
  const pct = Math.round(project.percent_complete ?? 0)
  const projectClosed = project.status === 'Completed' || project.status === 'Cancelled'
  const canComplete = counts.total > 0 && counts.open === 0
  const loading = isLoading && tasks.length === 0

  const saveNotes = (html: string) => {
    update.mutate(
      { name: project.name, patch: { notes: html || null } },
      {
        onSuccess: () => {
          setEditingNotes(false)
          toast.success('Notes saved')
        },
      },
    )
  }

  const completeProject = async () => {
    const report = `/reports/project/${encodeURIComponent(project.name)}`
    if (projectClosed) {
      navigate(report)
      return
    }
    const ok = await confirm({
      title: 'Complete this project?',
      description: `All ${pluralize(counts.total, 'task')} are closed. The completion report opens next; ERPNext marks the project complete from its task progress.`,
      confirmLabel: 'Open the report',
      icon: <CircleCheck className="size-5 text-success-fg" />,
    })
    if (ok) navigate(report)
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto" data-testid="overview-view">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 p-4">
        {/* ---- header ---- */}
        <Card padding="lg" data-testid="overview-header">
          <div className="flex flex-wrap items-start gap-6">
            <div className="min-w-[260px] flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge color={colorForString(space)} dot>
                  {space}
                </Badge>
                {status && (
                  <Badge color={status.color} dot data-testid="overview-status">
                    {status.label}
                  </Badge>
                )}
                {schedule?.late && (
                  <Badge variant="danger" icon={<TriangleAlert />} data-testid="overview-late">
                    Past planned end
                  </Badge>
                )}
              </div>
              <h1 className="mt-2 truncate text-2xl font-semibold text-text">{project.project_name}</h1>
              <p className="text-sm text-text-3">{project.name}</p>
              <KeyValue
                className="mt-4"
                columns={2}
                labelWidth={96}
                items={[
                  {
                    key: 'dates',
                    label: 'Planned',
                    icon: <CalendarDays />,
                    value: (
                      <span className={cn('tnum', schedule?.late ? 'font-medium text-danger-fg' : '')} data-testid="overview-dates">
                        {formatDateSmart(project.expected_start_date, today, false) || '…'} → {formatDateSmart(project.expected_end_date, today, false) || '…'}
                        {schedule?.plannedDays ? <span className="ml-1 text-text-3">({pluralize(schedule.plannedDays, 'day')})</span> : null}
                      </span>
                    ),
                  },
                  { key: 'priority', label: 'Priority', icon: <Flag />, value: project.priority ?? '—' },
                  { key: 'company', label: 'Company', icon: <Building2 />, value: project.company ?? '—' },
                  {
                    key: 'tasks',
                    label: 'Tasks',
                    icon: <ChartPie />,
                    value: loading ? <Skeleton variant="text" width={120} /> : `${counts.total} · ${counts.open} open · ${counts.completed} done${counts.overdue ? ` · ${counts.overdue} overdue` : ''}`,
                  },
                  { key: 'estimate', label: 'Estimated', icon: <Clock />, value: loading ? <Skeleton variant="text" width={60} /> : formatHours(counts.estimatedHours) },
                  {
                    key: 'members',
                    label: 'Members',
                    icon: <Users />,
                    value:
                      project.users.length > 0 ? (
                        <span className="inline-flex items-center gap-2">
                          <AvatarStack users={project.users.map((u) => ({ name: u.full_name || u.user, seed: u.user, src: u.image }))} max={6} size="xs" data-testid="overview-members" />
                          <span className="text-text-2">{pluralize(project.users.length, 'member')}</span>
                        </span>
                      ) : (
                        <span className="text-text-3">No members yet</span>
                      ),
                  },
                ]}
              />
            </div>
            <div className="flex flex-col items-center gap-1.5 px-2" data-testid="overview-progress">
              <ProgressRing value={pct} size={104} strokeWidth={9} showValue label="Project progress" className="[&>span]:text-xl [&>span]:font-semibold [&>span]:text-text" />
              <span className="text-xs text-text-3">{project.percent_complete_method}</span>
            </div>
            <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
              {canEdit && (
                <Tooltip
                  content={
                    projectClosed
                      ? 'Open the completion report'
                      : canComplete
                        ? 'Every task is closed — open the completion report'
                        : counts.total === 0
                          ? 'Add tasks first'
                          : `${pluralize(counts.open, 'open task')} must be completed or cancelled first`
                  }
                >
                  <span className="inline-flex">
                    <Button variant="primary" leftIcon={<CircleCheck />} disabled={!projectClosed && !canComplete} onClick={() => void completeProject()} data-testid="overview-complete">
                      {projectClosed ? 'View report' : 'Complete project'}
                    </Button>
                  </span>
                </Tooltip>
              )}
              {canEdit && !projectClosed && !canComplete && counts.total > 0 && (
                <p className="max-w-[220px] text-right text-xs text-text-3" data-testid="overview-complete-hint">
                  {pluralize(counts.open, 'open task')} remaining{counts.overdue ? `, ${counts.overdue} overdue` : ''}.
                </p>
              )}
            </div>
          </div>
        </Card>

        {/* ---- notes ---- */}
        <Card data-testid="overview-notes">
          <CardHeader className="mb-2">
            <CardTitle className="flex items-center gap-2">
              <Pencil className="size-4 text-text-3" aria-hidden="true" /> Notes
            </CardTitle>
            {canEdit && !editingNotes && (
              <Button size="xs" variant="ghost" leftIcon={<Pencil />} onClick={() => setEditingNotes(true)} data-testid="overview-notes-edit">
                {project.notes ? 'Edit' : 'Add notes'}
              </Button>
            )}
          </CardHeader>
          {editingNotes ? (
            <NotesEditor initial={project.notes} onSave={saveNotes} onCancel={() => setEditingNotes(false)} saving={update.isPending} />
          ) : project.notes ? (
            <div className="rich-text text-sm text-text" dangerouslySetInnerHTML={{ __html: sanitize(project.notes) }} data-testid="overview-notes-body" />
          ) : (
            <p className="text-sm text-text-3">{canEdit ? 'No notes yet. Capture the scope, decisions and useful links for the team.' : 'The Project Manager has not added notes yet.'}</p>
          )}
        </Card>

        {/* ---- widgets ---- */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="overview-widgets">
          <Widget title="Tasks by status" icon={<ChartPie />} testId="overview-status-donut">
            {loading ? <Skeleton height={160} /> : <StatusDonut slices={slices} total={counts.total} />}
          </Widget>

          <Widget title="Overdue" icon={<TriangleAlert />} count={overdue.length} tone={overdue.length > 0 ? 'danger' : undefined} testId="overview-overdue">
            {loading ? (
              <WidgetSkeleton />
            ) : overdue.length === 0 ? (
              <WidgetEmpty text={counts.open > 0 ? 'Nothing is overdue. Nice.' : 'No open tasks.'} />
            ) : (
              <ul className="-mx-2 max-h-72 overflow-auto">
                {overdue.map(({ task, daysLate }) => (
                  <TaskLine key={task.name} task={task} onOpen={onOpenTask} users={users} right={<span className="font-medium tnum text-danger-fg">{pluralize(daysLate, 'day')} late</span>} sub={`Due ${formatDateSmart(task.exp_end_date, today, false)}`} />
                ))}
              </ul>
            )}
          </Widget>

          <Widget title={`Due in the next ${UPCOMING_DAYS} days`} icon={<CalendarDays />} count={upcoming.length} testId="overview-upcoming">
            {loading ? (
              <WidgetSkeleton />
            ) : upcoming.length === 0 ? (
              <WidgetEmpty text="No deadlines this week." />
            ) : (
              <ul className="-mx-2 max-h-72 overflow-auto">
                {upcoming.map((task) => {
                  const due = dateOnly(task.exp_end_date)
                  const label = relativeLabel(due, today)
                  return (
                    <TaskLine
                      key={task.name}
                      task={task}
                      onOpen={onOpenTask}
                      users={users}
                      right={<span className={cn('tnum', due === today ? 'font-medium text-warning-fg' : 'text-text-2')}>{label}</span>}
                      sub={formatDateSmart(task.exp_end_date, today)}
                    />
                  )
                })}
              </ul>
            )}
          </Widget>

          <Widget title="Recent activity" icon={<Clock />} testId="overview-recent">
            {loading ? (
              <WidgetSkeleton />
            ) : recent.length === 0 ? (
              <WidgetEmpty text="No tasks yet." />
            ) : (
              <ul className="-mx-2 max-h-72 overflow-auto">
                {recent.map((task) => (
                  <TaskLine
                    key={task.name}
                    task={task}
                    onOpen={onOpenTask}
                    users={users}
                    right={
                      <time className="text-xs tnum text-text-3" dateTime={task.modified} title={formatDateSmart(task.modified, today)}>
                        {relativeTime(task.modified)}
                      </time>
                    }
                    sub={`by ${nameOf(task.modified_by)}`}
                  />
                ))}
              </ul>
            )}
          </Widget>

          <Widget title="Members" icon={<Users />} count={members.length} testId="overview-member-stats">
            {loading ? (
              <WidgetSkeleton />
            ) : members.length === 0 ? (
              <WidgetEmpty text="No members or assignees yet." />
            ) : (
              <ul className="-mx-2 max-h-72 overflow-auto">
                {members.map((m) => {
                  const u = users.get(m.user)
                  const name = nameOf(m.user)
                  return (
                    <li key={m.user} className="flex items-center gap-2.5 rounded-control px-2 py-1.5" data-testid="overview-member-row">
                      <Avatar name={name} seed={m.user} src={u?.user_image} size="sm" />
                      <span className="min-w-0 flex-1 truncate text-sm text-text">{name}</span>
                      <span className="flex shrink-0 items-center gap-1 text-xs">
                        <Badge variant="neutral" title="Open tasks">
                          {m.open} open
                        </Badge>
                        {m.overdue > 0 && (
                          <Badge variant="danger" title="Overdue tasks">
                            {m.overdue} overdue
                          </Badge>
                        )}
                        <Badge variant="success" title="Completed tasks">
                          {m.done} done
                        </Badge>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </Widget>

          <Widget title="Schedule" icon={<CalendarDays />} testId="overview-schedule">
            {schedule && (schedule.start || schedule.end) ? <ScheduleWidget schedule={schedule} project={project} pct={pct} /> : <WidgetEmpty text="No planned dates on the project." />}
          </Widget>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Widgets
// ---------------------------------------------------------------------------

interface WidgetProps {
  title: string
  icon: ReactNode
  count?: number
  tone?: 'danger'
  testId: string
  children: ReactNode
}

function Widget({ title, icon, count, tone, testId, children }: WidgetProps) {
  return (
    <Card data-testid={testId}>
      <CardHeader className="mb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <span className="inline-flex text-text-3 [&_svg]:size-4">{icon}</span>
          {title}
          {count !== undefined && (
            <Badge variant={tone === 'danger' && count > 0 ? 'danger' : 'neutral'} size="xs">
              {count}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      {children}
    </Card>
  )
}

function WidgetEmpty({ text }: { text: string }) {
  return <p className="py-6 text-center text-sm text-text-3">{text}</p>
}

function WidgetSkeleton() {
  return (
    <div className="flex flex-col gap-2 py-1" aria-busy="true">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} variant="text" width={`${60 + ((i * 13) % 35)}%`} />
      ))}
    </div>
  )
}

interface TaskLineProps {
  task: Task
  onOpen: (name: string) => void
  users: Map<string, AppUser>
  right?: ReactNode
  sub?: string
}

/** One row in a widget list: status pill, subject (opens the task), assignees, right-hand slot. */
function TaskLine({ task, onOpen, users, right, sub }: TaskLineProps) {
  const assignees = task.assignees.map((id) => {
    const u = users.get(id)
    return { name: u?.full_name ?? id, seed: id, src: u?.user_image ?? null }
  })
  return (
    <li>
      <button type="button" onClick={() => onOpen(task.name)} className="row-hover flex w-full items-center gap-2.5 rounded-control px-2 py-1.5 text-left" data-testid="overview-task-line" data-task={task.name}>
        <StatusPill value={task.status} size="xs" variant="dot" showLabel={false} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-text">{task.subject}</span>
          {sub && <span className="block truncate text-xs text-text-3">{sub}</span>}
        </span>
        {assignees.length > 0 && <AvatarStack users={assignees} max={2} size="xs" tooltips={false} />}
        {right && <span className="shrink-0 text-xs">{right}</span>}
      </button>
    </li>
  )
}

function StatusDonut({ slices, total }: { slices: ReturnType<typeof statusBreakdown>; total: number }) {
  if (total === 0) return <WidgetEmpty text="No tasks yet." />
  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0" style={{ width: 160, height: 160 }}>
        <PieChart width={160} height={160} role="img" aria-label={`Tasks by status: ${slices.map((s) => `${s.label} ${s.value}`).join(', ')}`}>
          <Pie data={slices} dataKey="value" nameKey="label" cx="50%" cy="50%" innerRadius={50} outerRadius={74} paddingAngle={slices.length > 1 ? 2 : 0} stroke="var(--color-bg-elevated)" strokeWidth={2} isAnimationActive={false}>
            {slices.map((s) => (
              <Cell key={s.status} fill={s.color} />
            ))}
          </Pie>
          <ChartTooltip
            cursor={false}
            content={({ active, payload }) => {
              const p = active && payload && payload.length > 0 ? (payload[0] as { payload?: { label: string; value: number } }).payload : undefined
              if (!p) return null
              return (
                <div className="rounded-md bg-tooltip px-2 py-1 text-xs text-tooltip-fg shadow-md">
                  {p.label}: {p.value} ({percent(p.value, total)})
                </div>
              )
            }}
          />
        </PieChart>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-semibold tnum text-text">{total}</span>
          <span className="text-2xs uppercase tracking-wide text-text-3">tasks</span>
        </div>
      </div>
      <ul className="flex min-w-0 flex-1 flex-col gap-1" data-testid="overview-status-legend">
        {slices.map((s) => (
          <li key={s.status} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-text-2">{s.label}</span>
            <span className="tnum text-text">{s.value}</span>
            <span className="w-10 text-right text-xs tnum text-text-3">{percent(s.value, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ScheduleWidget({ schedule, project, pct }: { schedule: NonNullable<ReturnType<typeof scheduleSummary>>; project: Project; pct: number }) {
  const today = todayFn()
  const remaining = schedule.daysRemaining
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="text-text-2">
          {formatDateSmart(schedule.start, today, false) || '…'} → <span className={cn(schedule.late && 'font-medium text-danger-fg')}>{formatDateSmart(schedule.end, today, false) || '…'}</span>
        </span>
        {remaining !== null && (
          <Badge variant={schedule.late ? 'danger' : remaining <= 7 ? 'warning' : 'neutral'}>
            {remaining < 0 ? `${pluralize(-remaining, 'day')} over` : remaining === 0 ? 'Ends today' : `${pluralize(remaining, 'day')} left`}
          </Badge>
        )}
      </div>
      {schedule.elapsedPercent !== null && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-text-3">
            <span>Time elapsed</span>
            <span className="tnum">{schedule.elapsedPercent}%</span>
          </div>
          <ProgressBar value={schedule.elapsedPercent} size="sm" color={schedule.late ? 'var(--color-danger)' : 'var(--color-text-3)'} label="Planned time elapsed" />
          <div className="flex items-center justify-between text-xs text-text-3">
            <span>Work complete ({project.percent_complete_method})</span>
            <span className="tnum">{pct}%</span>
          </div>
          <ProgressBar value={pct} size="sm" label="Work complete" />
          {schedule.elapsedPercent > pct + 10 && !schedule.late && (
            <p className="text-xs text-warning-fg">Time is running ahead of progress.</p>
          )}
        </div>
      )}
    </div>
  )
}
