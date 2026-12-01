/**
 * DashboardPage — `/dashboard`: workspace KPIs (open, overdue, due this
 * week, completed this month with a last-month delta, on-time rate, hours
 * this week), charts (tasks by status, tasks by assignee, 30-day burndown,
 * priority breakdown, late days by person, workload for the next 14 days)
 * and the project cards grid. A project filter and a Mine / Team toggle
 * scope everything; the Topbar has a refresh action. Members see the same
 * dashboard read-only.
 *
 * Props: none (route element).
 */
import { AlarmClock, CalendarDays, CalendarRange, CircleAlert, CircleCheck, Clock, FolderKanban, LayoutDashboard, ListTodo, RefreshCw, Target } from 'lucide-react'
import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { TimeQuery } from '@/domain/types'
import { PROJECT_STATUS_BY_VALUE, colorForString } from '@/domain/constants'
import { type LatenessContext, burndownSeries } from '@/domain/deadlines'
import { addDays, endOfWeek, formatDate, formatDateSmart, formatLongDate, startOfWeek, today as todayFn } from '@/domain/dates'
import { formatHours } from '@/domain/format'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { Badge, Button, Card, EmptyState, IconButton, ProgressRing, SegmentedControl, Skeleton } from '@/components/ui'
import { Topbar } from '@/components/layout/Topbar'
import { ProjectPicker } from '@/components/pickers'
import { keys } from '@/queries/keys'
import { useProjects } from '@/queries/useProjects'
import { useAllTasks } from '@/queries/useTasks'
import { useTimeEntries } from '@/queries/useTimesheets'
import { useUsers } from '@/queries/useUsers'
import { useCanEdit, useCurrentUserId } from '@/store/session'
import { StatTile } from '@/features/reports/StatTile'
import { AXIS_LINE, AXIS_TICK, CURSOR_FILL, CURSOR_LINE, GRID_STROKE, REFERENCE_STROKE, SERIES, barChartHeight, shortName } from '@/features/reports/chartTheme'
import { ChartCard, ChartTooltip, Donut } from '@/features/reports/charts'
import { formatRate } from '@/features/reports/reportModel'
import { type ProjectCardModel, dashboardKpis, lateDaysByPerson, priorityBreakdown, projectCards, scopeTasks, statusSlices, tasksByAssignee, workloadChart } from './dashboardModel'

type Whose = 'me' | 'team'

const BURNDOWN_DAYS = 30

export default function DashboardPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const canEdit = useCanEdit()
  const me = useCurrentUserId()
  const today = todayFn()
  const [project, setProject] = useState<string | null>(null)
  const [whose, setWhose] = useLocalStorage<Whose>('manna-projects.dashboard.whose', 'team')
  const mine = whose === 'me' && me ? me : null

  const tasksQ = useAllTasks(true)
  const projectsQ = useProjects()
  const { data: users } = useUsers()
  const weekStart = startOfWeek(today)
  const weekEnd = endOfWeek(today)
  const timeQuery = useMemo<TimeQuery>(() => ({ from: weekStart, to: weekEnd }), [weekStart, weekEnd])
  const { data: timeEntries } = useTimeEntries(timeQuery)

  const tasks = tasksQ.data
  const projects = projectsQ.data
  const userList = useMemo(() => users ?? [], [users])
  const ctx = useMemo<LatenessContext>(() => ({ today, timeEntries: timeEntries ?? [] }), [today, timeEntries])

  const scoped = useMemo(() => scopeTasks(tasks ?? [], { project, mine }), [tasks, project, mine])
  const kpis = useMemo(() => dashboardKpis(scoped, ctx), [scoped, ctx])
  const slices = useMemo(() => statusSlices(scoped), [scoped])
  const assignees = useMemo(() => tasksByAssignee(scoped, userList, today), [scoped, userList, today])
  const burndown = useMemo(() => burndownSeries(scoped, addDays(today, -(BURNDOWN_DAYS - 1)), today), [scoped, today])
  const priorities = useMemo(() => priorityBreakdown(scoped), [scoped])
  const lateDays = useMemo(() => lateDaysByPerson(scoped, userList, ctx), [scoped, userList, ctx])
  const workload = useMemo(() => workloadChart(scoped, userList, today), [scoped, userList, today])
  const cards = useMemo(() => projectCards((projects ?? []).filter((p) => !project || p.name === project), scoped, today), [projects, project, scoped, today])

  const loading = (tasksQ.isLoading && !tasks) || (projectsQ.isLoading && !projects)
  const error = (!tasks && tasksQ.error) || (!projects && projectsQ.error) || null
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: keys.tasks.all })
    void queryClient.invalidateQueries({ queryKey: keys.projects.all })
    void queryClient.invalidateQueries({ queryKey: keys.time.all })
    void queryClient.invalidateQueries({ queryKey: keys.users.all })
  }
  const fetching = tasksQ.isFetching || projectsQ.isFetching

  const { current, previousMonth } = kpis
  const completedDelta = { value: current.completedThisMonth - previousMonth.completedThisMonth, label: 'vs last month' }
  const rateDelta =
    current.onTimeRate !== null && previousMonth.onTimeRate !== null
      ? { value: Math.round((current.onTimeRate - previousMonth.onTimeRate) * 100), label: 'pts vs last month', format: (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}` }
      : null
  const rateTone = current.onTimeRate === null ? 'neutral' : current.onTimeRate >= 0.8 ? 'success' : current.onTimeRate >= 0.5 ? 'warning' : 'danger'
  const scopeLabel = [project ? (projects?.find((p) => p.name === project)?.project_name ?? project) : 'All projects', mine ? 'my tasks' : 'whole team'].join(' · ')

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="dashboard-page">
      <Topbar
        breadcrumb={[{ label: 'Dashboard', icon: <LayoutDashboard /> }]}
        actions={
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 items-center rounded-control border border-border bg-bg px-0.5">
              <ProjectPicker value={project} onChange={setProject} projects={projects} allowNone placeholder="All projects" data-testid="dashboard-project" />
            </span>
            <SegmentedControl<Whose>
              aria-label="Whose tasks"
              size="xs"
              value={whose}
              onValueChange={setWhose}
              options={[
                { value: 'me', label: 'Mine' },
                { value: 'team', label: canEdit ? 'Team' : 'Everyone' },
              ]}
              data-testid="dashboard-whose"
            />
            <IconButton label="Refresh" icon={<RefreshCw className={cn(fetching && 'animate-spin')} />} onClick={refresh} disabled={fetching} data-testid="dashboard-refresh" />
          </div>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5 px-6 py-5">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-text">Dashboard</h1>
              <p className="text-sm text-text-3">
                {formatDate(today, 'EEEE, d MMMM yyyy')} · {scopeLabel}
              </p>
            </div>
            <span className="text-xs text-text-3">
              {scoped.length} tasks in scope · week {formatDateSmart(weekStart, today, false)} – {formatDateSmart(weekEnd, today, false)}
            </span>
          </header>

          {loading ? (
            <div className="flex flex-col gap-5" aria-busy="true" data-testid="dashboard-loading">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                {Array.from({ length: 6 }, (_, i) => (
                  <Skeleton key={i} height={84} className="rounded-card" />
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                {Array.from({ length: 6 }, (_, i) => (
                  <Skeleton key={i} height={260} className="rounded-card" />
                ))}
              </div>
            </div>
          ) : error ? (
            <EmptyState
              icon={CircleAlert}
              title="The dashboard could not load"
              description={errorMessage(error)}
              action={
                <Button
                  onClick={() => {
                    void tasksQ.refetch()
                    void projectsQ.refetch()
                  }}
                >
                  Try again
                </Button>
              }
              data-testid="dashboard-error"
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-testid="dashboard-kpis">
                <StatTile label="Open tasks" value={current.open} icon={<ListTodo />} tone="info" hint={`${current.overdue} overdue`} onClick={() => navigate('/everything/list')} data-testid="kpi-open" />
                <StatTile label="Overdue" value={current.overdue} icon={<AlarmClock />} tone={current.overdue > 0 ? 'danger' : 'neutral'} hint="Open past the due date" data-testid="kpi-overdue" />
                <StatTile label="Due this week" value={current.dueThisWeek} icon={<CalendarRange />} tone={current.dueThisWeek > 0 ? 'warning' : 'neutral'} hint={`${formatDateSmart(weekStart, today, false)} – ${formatDateSmart(weekEnd, today, false)}`} data-testid="kpi-week" />
                <StatTile label="Completed this month" value={current.completedThisMonth} icon={<CircleCheck />} tone="success" delta={completedDelta} data-testid="kpi-completed" />
                <StatTile label="On-time rate" value={formatRate(current.onTimeRate)} icon={<Target />} tone={rateTone} hint="Completed this month" delta={rateDelta} data-testid="kpi-ontime" />
                <StatTile label="Hours this week" value={current.hoursThisWeek > 0 ? formatHours(current.hoursThisWeek) : '0h'} icon={<Clock />} hint="Logged in timesheets" data-testid="kpi-hours" />
              </div>

              <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3" data-testid="dashboard-charts">
                <ChartCard title="Tasks by status" description="Every task in scope" data-testid="chart-status">
                  <div className="px-2 pt-1">
                    <Donut slices={slices} centerLabel="tasks" size={150} />
                  </div>
                </ChartCard>

                <ChartCard
                  title="Tasks by assignee"
                  description="Top 10 by workload"
                  legend={[
                    { label: 'Open', color: SERIES.open },
                    { label: 'Overdue', color: SERIES.overdue },
                    { label: 'Completed', color: SERIES.completed },
                  ]}
                  data-testid="chart-assignee"
                >
                  {assignees.length === 0 ? (
                    <ChartEmpty>No tasks in scope.</ChartEmpty>
                  ) : (
                    <ResponsiveContainer width="100%" height={barChartHeight(assignees.length)}>
                      <BarChart data={assignees} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap={6}>
                        <CartesianGrid stroke={GRID_STROKE} horizontal={false} />
                        <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
                        <YAxis type="category" dataKey="label" width={110} tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v: string) => shortName(v)} />
                        <Tooltip cursor={CURSOR_FILL} content={<ChartTooltip total />} />
                        <Bar dataKey="open" name="Open" stackId="a" fill={SERIES.open} isAnimationActive={false} />
                        <Bar dataKey="overdue" name="Overdue" stackId="a" fill={SERIES.overdue} isAnimationActive={false} />
                        <Bar dataKey="completed" name="Completed" stackId="a" fill={SERIES.completed} radius={[0, 3, 3, 0]} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>

                <ChartCard
                  title={`Burndown · last ${BURNDOWN_DAYS} days`}
                  description="Remaining open tasks per day against a straight-line ideal"
                  legend={[
                    { label: 'Remaining', color: SERIES.brand },
                    { label: 'Completed', color: SERIES.completed, shape: 'line' },
                    { label: 'Ideal', color: REFERENCE_STROKE, shape: 'line' },
                  ]}
                  data-testid="chart-burndown"
                >
                  {burndown.length === 0 ? (
                    <ChartEmpty>Nothing to plot yet.</ChartEmpty>
                  ) : (
                    <ResponsiveContainer width="100%" height={230}>
                      <AreaChart data={burndown} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
                        <CartesianGrid stroke={GRID_STROKE} vertical={false} />
                        <XAxis dataKey="date" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} minTickGap={28} tickFormatter={(v: string) => formatDate(v, 'd MMM')} />
                        <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} width={32} />
                        <Tooltip cursor={CURSOR_LINE} content={<ChartTooltip labelFormat={(l) => formatLongDate(String(l))} />} />
                        <Area type="monotone" dataKey="remaining" name="Remaining" stroke={SERIES.brand} strokeWidth={2} fill={SERIES.brand} fillOpacity={0.15} dot={false} isAnimationActive={false} />
                        <Line type="monotone" dataKey="completed" name="Completed" stroke={SERIES.completed} strokeWidth={2} dot={false} isAnimationActive={false} />
                        <Line type="linear" dataKey="ideal" name="Ideal" stroke={REFERENCE_STROKE} strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>

                <ChartCard title="Priority breakdown" description="Open tasks by priority" data-testid="chart-priority">
                  {priorities.every((p) => p.count === 0) ? (
                    <ChartEmpty>No open tasks.</ChartEmpty>
                  ) : (
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={priorities} margin={{ top: 8, right: 16, bottom: 4, left: 0 }} barCategoryGap={18}>
                        <CartesianGrid stroke={GRID_STROKE} vertical={false} />
                        <XAxis dataKey="label" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
                        <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} width={32} />
                        <Tooltip cursor={CURSOR_FILL} content={<ChartTooltip />} />
                        <Bar dataKey="count" name="Open tasks" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                          {priorities.map((p) => (
                            <Cell key={p.key} fill={p.color} stroke="var(--color-border-strong)" strokeWidth={p.key === 'Low' ? 1 : 0} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>

                <ChartCard
                  title="Late days by person"
                  description="Completed late plus still overdue today"
                  legend={[
                    { label: 'Completed late', color: SERIES.review },
                    { label: 'Still overdue', color: SERIES.overdue },
                  ]}
                  data-testid="chart-latedays"
                >
                  {lateDays.length === 0 ? (
                    <ChartEmpty>No late days — everything is on schedule.</ChartEmpty>
                  ) : (
                    <ResponsiveContainer width="100%" height={barChartHeight(lateDays.length)}>
                      <BarChart data={lateDays} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap={6}>
                        <CartesianGrid stroke={GRID_STROKE} horizontal={false} />
                        <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
                        <YAxis type="category" dataKey="label" width={110} tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v: string) => shortName(v)} />
                        <Tooltip cursor={CURSOR_FILL} content={<ChartTooltip total format={(v) => `${v} ${v === 1 ? 'day' : 'days'}`} />} />
                        <Bar dataKey="completedLate" name="Completed late" stackId="a" fill={SERIES.review} isAnimationActive={false} />
                        <Bar dataKey="stillOverdue" name="Still overdue" stackId="a" fill={SERIES.overdue} radius={[0, 3, 3, 0]} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>

                <ChartCard
                  title="Workload · next 14 days"
                  description={`Remaining estimate hours scheduled ${formatDateSmart(workload.from, today, false)} – ${formatDateSmart(workload.to, today, false)} vs ${workload.capacity}h capacity`}
                  legend={[
                    { label: 'Within capacity', color: SERIES.brand },
                    { label: 'Over capacity', color: SERIES.overdue },
                  ]}
                  data-testid="chart-workload"
                >
                  {workload.rows.length === 0 ? (
                    <ChartEmpty>No estimated work scheduled in the next two weeks.</ChartEmpty>
                  ) : (
                    <ResponsiveContainer width="100%" height={barChartHeight(workload.rows.length)}>
                      <BarChart data={workload.rows} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 4 }} barCategoryGap={6}>
                        <CartesianGrid stroke={GRID_STROKE} horizontal={false} />
                        <XAxis type="number" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} unit="h" />
                        <YAxis type="category" dataKey="label" width={110} tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v: string) => shortName(v)} />
                        <Tooltip cursor={CURSOR_FILL} content={<ChartTooltip format={(v) => formatHours(v)} />} />
                        <ReferenceLine x={workload.capacity} stroke={REFERENCE_STROKE} strokeDasharray="4 4" label={{ value: 'capacity', position: 'insideTopRight', fill: 'var(--color-text-3)', fontSize: 10 }} />
                        <Bar dataKey="hours" name="Scheduled" radius={[0, 3, 3, 0]} isAnimationActive={false}>
                          {workload.rows.map((r) => (
                            <Cell key={r.user} fill={r.hours > r.capacity ? SERIES.overdue : SERIES.brand} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>
              </div>

              <section data-testid="dashboard-projects">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-md font-semibold text-text">
                    <FolderKanban className="size-4 text-brand" aria-hidden="true" /> Projects
                  </h2>
                  <span className="text-xs text-text-3">{cards.length} projects</span>
                </div>
                {cards.length === 0 ? (
                  <Card>
                    <EmptyState size="sm" icon={FolderKanban} title="No projects" description="Projects you can see appear here." />
                  </Card>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {cards.map((c) => (
                      <DashboardProjectCard key={c.project.name} card={c} today={today} onOpen={() => navigate(`/project/${encodeURIComponent(c.project.name)}`)} />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function ChartEmpty({ children }: { children: ReactNode }) {
  return <p className="px-2 py-10 text-center text-sm text-text-3">{children}</p>
}

function DashboardProjectCard({ card, today, onOpen }: { card: ProjectCardModel; today: string; onOpen: () => void }) {
  const p = card.project
  const status = PROJECT_STATUS_BY_VALUE[p.status]
  const pct = Math.round(p.percent_complete ?? 0)
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen()
    }
  }
  return (
    <Card interactive padding="none" onClick={onOpen} onKeyDown={onKeyDown} role="link" aria-label={`Open ${p.project_name}`} className={cn('flex flex-col', card.closed && 'opacity-75')} data-testid={`dashboard-project-${p.name}`}>
      <div className="flex items-start gap-3 p-4 pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: colorForString(p.project_type ?? 'General') }} aria-hidden="true" title={p.project_type ?? 'General'} />
            <h3 className="truncate text-md font-semibold text-text" title={p.project_name}>
              {p.project_name}
            </h3>
          </div>
          <p className="mt-0.5 truncate pl-[18px] text-xs text-text-3">{p.project_type ?? 'General'}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-[18px]">
            {status && (
              <Badge color={status.color} dot size="sm">
                {status.label}
              </Badge>
            )}
            {card.overdue > 0 && (
              <Badge variant="danger" icon={<AlarmClock />}>
                {card.overdue} overdue
              </Badge>
            )}
          </div>
        </div>
        <ProgressRing value={pct} size={46} strokeWidth={4} showValue label={`${p.project_name} progress`} />
      </div>
      <div className="mt-auto flex items-center gap-3 border-t border-border px-4 py-2 text-xs text-text-2">
        <span className="inline-flex items-center gap-1 tnum">
          <ListTodo className="size-3.5" aria-hidden="true" />
          {card.open} open
        </span>
        <span className={cn('ml-auto inline-flex items-center gap-1 tnum', card.late && 'font-medium text-danger-fg')} title={card.late ? 'Past the planned end date' : 'Planned end'}>
          <CalendarDays className="size-3.5" aria-hidden="true" />
          {p.expected_end_date ? `due ${formatDateSmart(p.expected_end_date, today, false)}` : 'No end date'}
        </span>
      </div>
    </Card>
  )
}
