/**
 * HomePage — "My Work" for the signed-in user (ARCHITECTURE §7 Home):
 * Today · Overdue · Next 7 days · Unscheduled tabs of TaskRow lists (open
 * tasks assigned to me), a count strip, today's meetings and recent projects.
 * Editors edit inline through the row pickers; members see static chips.
 * Project Managers can switch the lists to the whole team ("Mine" / "Team",
 * remembered in this browser).
 *
 * Props: none (route element).
 */
import { AlarmClock, CalendarClock, CalendarDays, CalendarRange, CircleAlert, CircleCheck, FolderKanban, House, Inbox, Sun, Video } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Meeting, Project, Task } from '@/domain/types'
import { PROJECT_STATUS_BY_VALUE, colorForString, isClosedStatus } from '@/domain/constants'
import { addDays, dateOnly, formatDate, formatDateSmart, startOfWeek, timePart, today as todayFn } from '@/domain/dates'
import { isOverdue } from '@/domain/deadlines'
import { sortTasks } from '@/domain/views'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { Badge, Button, Card, EmptyState, ProgressRing, SegmentedControl, Skeleton, SkeletonRows, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'
import { Topbar } from '@/components/layout/Topbar'
import { DueReasonDialog } from '@/components/task/DueReasonDialog'
import { TaskRow } from '@/components/task/TaskRow'
import { useTaskActions } from '@/components/task/useTaskActions'
import { useTaskModal } from '@/components/task/useTaskModal'
import { useMeetings } from '@/queries/useMeetings'
import { useProjects } from '@/queries/useProjects'
import { useAllTasks, useAssignedTasks } from '@/queries/useTasks'
import { useUserMap } from '@/queries/useUsers'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { useCanEdit, useCurrentUser } from '@/store/session'

type TabKey = 'today' | 'overdue' | 'next' | 'unscheduled'
type Whose = 'me' | 'team'

const TABS: ReadonlyArray<{ key: TabKey; label: string; icon: ReactNode; empty: string; mine: string; team: string }> = [
  { key: 'today', label: 'Today', icon: <Sun />, empty: 'Nothing due today', mine: 'Your tasks due today show up here.', team: 'Open tasks due today show up here.' },
  { key: 'overdue', label: 'Overdue', icon: <AlarmClock />, empty: 'No overdue tasks', mine: 'You are on top of every deadline.', team: 'The team is on top of every deadline.' },
  { key: 'next', label: 'Next 7 days', icon: <CalendarRange />, empty: 'Nothing due this week', mine: 'Your tasks due in the next seven days show up here.', team: 'Open tasks due in the next seven days show up here.' },
  { key: 'unscheduled', label: 'Unscheduled', icon: <CalendarClock />, empty: 'Everything has a due date', mine: 'Your open tasks without a due date show up here.', team: 'Open tasks without a due date show up here.' },
]

const MY_COLUMNS = ['project', 'exp_end_date', 'priority', 'progress'] as const
const TEAM_COLUMNS = ['project', 'assignees', 'exp_end_date', 'priority'] as const

function greeting(): string {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

function bucketMyWork(tasks: Task[], today: string): Record<TabKey, Task[]> {
  const open = tasks.filter((t) => !isClosedStatus(t.status))
  const week = addDays(today, 7)
  return {
    today: sortTasks(
      open.filter((t) => dateOnly(t.exp_end_date) === today),
      'priority',
    ),
    overdue: sortTasks(
      open.filter((t) => isOverdue(t, today)),
      'due',
    ),
    next: sortTasks(
      open.filter((t) => {
        const d = dateOnly(t.exp_end_date)
        return d !== null && d > today && d <= week
      }),
      'due',
    ),
    unscheduled: sortTasks(
      open.filter((t) => !t.exp_end_date),
      'priority',
    ),
  }
}

export default function HomePage() {
  const user = useCurrentUser()
  const canEdit = useCanEdit()
  const today = todayFn()
  const [whose, setWhose] = useLocalStorage<Whose>('manna-projects.home.whose', 'me')
  const team = canEdit && whose === 'team'
  const mineQ = useAssignedTasks(user?.name, { enabled: !team })
  const teamQ = useAllTasks(true, { enabled: team })
  const { data: tasks, isLoading, error, refetch } = team ? teamQ : mineQ
  const { data: projects } = useProjects()
  const meetingsQuery = useMemo(() => ({ from: today, to: today }), [today])
  const { data: meetings, isLoading: meetingsLoading } = useMeetings(meetingsQuery)
  const userMap = useUserMap()
  const actions = useTaskActions()
  const { open: openTask } = useTaskModal()
  // null = automatic: the first non-empty tab (Today → Overdue → Next 7 days → Unscheduled)
  const [pickedTab, setTab] = useState<TabKey | null>(null)

  const buckets = useMemo(() => bucketMyWork(tasks ?? [], today), [tasks, today])
  const tab: TabKey = pickedTab ?? TABS.find((t) => buckets[t.key].length > 0)?.key ?? 'today'
  const doneThisWeek = useMemo(() => {
    const from = startOfWeek(today)
    return (tasks ?? []).filter((t) => t.status === 'Completed' && (t.completed_on ?? '') >= from).length
  }, [tasks, today])
  const recentProjects = useMemo(
    () =>
      [...(projects ?? [])]
        .filter((p) => p.status === 'Open' || p.status === 'On hold')
        .sort((a, b) => (a.modified < b.modified ? 1 : -1))
        .slice(0, 6),
    [projects],
  )
  const firstName = (user?.full_name ?? '').split(' ')[0] ?? ''

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="home-page">
      <Topbar breadcrumb={[{ label: 'Home', icon: <House /> }]} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-6 py-6">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm text-text-3">{formatDate(today, 'EEEE, d MMMM yyyy')}</p>
              <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-text">
                {greeting()}
                {firstName ? `, ${firstName}` : ''}
              </h1>
            </div>
            <div className="flex flex-wrap gap-2" aria-label="My work summary">
              <Stat label="Overdue" value={buckets.overdue.length} tone={buckets.overdue.length > 0 ? 'danger' : 'neutral'} onClick={() => setTab('overdue')} loading={isLoading} />
              <Stat label="Due today" value={buckets.today.length} tone={buckets.today.length > 0 ? 'warning' : 'neutral'} onClick={() => setTab('today')} loading={isLoading} />
              <Stat label="Next 7 days" value={buckets.next.length} tone="info" onClick={() => setTab('next')} loading={isLoading} />
              <Stat label="Done this week" value={doneThisWeek} tone="success" loading={isLoading} />
            </div>
          </header>

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Card padding="none" className="min-w-0 overflow-hidden" data-testid="my-work">
              <div className="flex items-center justify-between gap-3 px-4 pt-3">
                <h2 className="text-md font-semibold text-text">{team ? 'Team work' : 'My Work'}</h2>
                <div className="flex items-center gap-3">
                  {canEdit && (
                    <SegmentedControl<Whose>
                      aria-label="Whose tasks"
                      size="xs"
                      value={team ? 'team' : 'me'}
                      onValueChange={setWhose}
                      options={[
                        { value: 'me', label: 'Mine' },
                        { value: 'team', label: 'Team' },
                      ]}
                      data-testid="home-whose"
                    />
                  )}
                  <Link to="/everything/list" className="text-sm text-text-2 hover:text-brand">
                    All tasks
                  </Link>
                </div>
              </div>
              <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
                <TabsList className="px-3">
                  {TABS.map((t) => (
                    <TabsTrigger key={t.key} value={t.key} icon={t.icon} count={isLoading ? undefined : buckets[t.key].length} data-testid={`home-tab-${t.key}`}>
                      {t.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {TABS.map((t) => (
                  <TabsContent key={t.key} value={t.key} className="min-h-[280px]">
                    {isLoading && !tasks ? (
                      <SkeletonRows rows={6} columns={3} />
                    ) : error && !tasks ? (
                      <EmptyState icon={CircleAlert} title="Your tasks could not load" description={errorMessage(error)} action={<Button onClick={() => void refetch()}>Try again</Button>} />
                    ) : buckets[t.key].length === 0 ? (
                      <EmptyState
                        icon={t.key === 'overdue' ? CircleCheck : CalendarDays}
                        title={t.empty}
                        description={team ? t.team : t.mine}
                        action={
                          canEdit && !team ? (
                            <Button size="sm" variant="ghost" onClick={() => setWhose('team')}>
                              See the team’s tasks
                            </Button>
                          ) : undefined
                        }
                      />
                    ) : (
                      <div className="overflow-x-auto" role="table" aria-label={`${t.label} tasks`}>
                        <div>
                          {buckets[t.key].map((task) => (
                            <TaskRow
                              key={task.name}
                              task={task}
                              columns={team ? TEAM_COLUMNS : MY_COLUMNS}
                              onOpen={openTask}
                              users={userMap}
                              today={today}
                              actions={actions}
                              projects={projects}
                              showCheckbox={false}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </TabsContent>
                ))}
              </Tabs>
            </Card>

            <div className="flex min-w-0 flex-col gap-6">
              <MeetingsCard meetings={meetings ?? []} loading={meetingsLoading} projects={projects ?? []} />
              <RecentProjectsCard projects={recentProjects} loading={!projects} />
            </div>
          </div>
        </div>
      </div>
      <DueReasonDialog
        open={actions.pendingDue !== null}
        from={actions.pendingDue?.task.exp_end_date ?? null}
        to={actions.pendingDue?.due ?? null}
        subject={actions.pendingDue?.task.subject}
        onConfirm={actions.confirmDue}
        onCancel={actions.cancelDue}
      />
    </div>
  )
}

function Stat({ label, value, tone, onClick, loading }: { label: string; value: number; tone: 'danger' | 'warning' | 'info' | 'success' | 'neutral'; onClick?: () => void; loading?: boolean }) {
  const toneClass = {
    danger: 'text-danger-fg',
    warning: 'text-warning-fg',
    info: 'text-info-fg',
    success: 'text-success-fg',
    neutral: 'text-text',
  }[tone]
  const body = (
    <>
      <span className={cn('text-xl font-semibold tnum leading-6', toneClass)}>{loading ? <Skeleton width={20} height={20} className="inline-block align-middle" /> : value}</span>
      <span className="text-xs text-text-3">{label}</span>
    </>
  )
  const cls = 'flex min-w-[104px] flex-col items-start gap-0.5 rounded-card border border-border bg-bg-elevated px-3 py-2 text-left shadow-card'
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, 'transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-brand')}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function MeetingsCard({ meetings, loading, projects }: { meetings: Meeting[]; loading: boolean; projects: Project[] }) {
  return (
    <Card padding="none" data-testid="home-meetings">
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <h2 className="flex items-center gap-2 text-md font-semibold text-text">
          <Video className="size-4 text-brand" aria-hidden="true" /> Today’s meetings
        </h2>
        <Link to="/meeting" className="text-sm text-text-2 hover:text-brand">
          Meeting mode
        </Link>
      </div>
      {loading ? (
        <div className="flex flex-col gap-2 px-4 pb-4">
          <Skeleton height={36} />
          <Skeleton height={36} />
        </div>
      ) : meetings.length === 0 ? (
        <EmptyState size="sm" icon={Inbox} title="No meetings today" description="Start the daily work meeting from Meeting mode." />
      ) : (
        <ul className="flex flex-col pb-2">
          {meetings.map((m) => {
            const projectName = m.project ? (projects.find((p) => p.name === m.project)?.project_name ?? m.project) : 'All projects'
            const to = `/meeting${m.project ? `?project=${encodeURIComponent(m.project)}` : ''}`
            return (
              <li key={m.name}>
                <Link to={to} className="flex items-center gap-3 px-4 py-2 hover:bg-bg-hover">
                  <span className="w-11 shrink-0 text-sm font-semibold tnum text-text">{timePart(m.starts_on) ?? 'All day'}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-text">{m.subject}</span>
                    <span className="block truncate text-xs text-text-3">{projectName}</span>
                  </span>
                  <Badge variant={m.status === 'Completed' ? 'success' : m.status === 'Open' ? 'brand' : 'neutral'} size="xs">
                    {m.status === 'Open' ? 'Scheduled' : m.status}
                  </Badge>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function RecentProjectsCard({ projects, loading }: { projects: Project[]; loading: boolean }) {
  const today = todayFn()
  return (
    <Card padding="none" data-testid="home-projects">
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <h2 className="flex items-center gap-2 text-md font-semibold text-text">
          <FolderKanban className="size-4 text-brand" aria-hidden="true" /> Recent projects
        </h2>
        <Link to="/dashboard" className="text-sm text-text-2 hover:text-brand">
          Dashboard
        </Link>
      </div>
      {loading ? (
        <div className="flex flex-col gap-2 px-4 pb-4">
          <Skeleton height={40} />
          <Skeleton height={40} />
          <Skeleton height={40} />
        </div>
      ) : projects.length === 0 ? (
        <EmptyState size="sm" icon={FolderKanban} title="No active projects" description="Projects you can see appear here." />
      ) : (
        <ul className="flex flex-col pb-2">
          {projects.map((p) => {
            const st = PROJECT_STATUS_BY_VALUE[p.status]
            const late = p.expected_end_date && p.expected_end_date < today && p.percent_complete < 100
            return (
              <li key={p.name}>
                <Link to={`/project/${encodeURIComponent(p.name)}`} className="flex items-center gap-3 px-4 py-2 hover:bg-bg-hover">
                  <ProgressRing value={p.percent_complete} size={30} strokeWidth={3} label={`${p.project_name} progress`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorForString(p.name) }} aria-hidden="true" />
                      <span className="truncate text-sm font-medium text-text">{p.project_name}</span>
                    </span>
                    <span className={cn('block truncate text-xs', late ? 'text-danger-fg' : 'text-text-3')}>
                      {Math.round(p.percent_complete)}% · {p.expected_end_date ? `due ${formatDateSmart(p.expected_end_date, today, false)}` : 'no end date'}
                    </span>
                  </span>
                  {p.status !== 'Open' && st && (
                    <Badge color={st.color} size="xs">
                      {st.label}
                    </Badge>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
