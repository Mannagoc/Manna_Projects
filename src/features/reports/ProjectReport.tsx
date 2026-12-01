/**
 * ProjectReport — `/reports/project/:name`: the printable project completion
 * report (`buildProjectReport`): header with space, status, owner and
 * members, planned vs actual dates, days planned / worked / extension and
 * % complete; KPI tiles; tasks-by-status donut; event timeline; late tasks
 * with the people responsible; deadline extensions; people performance;
 * hours by person; meetings held and meeting notes. Print (A4 through
 * src/styles/print.css), CSV (every task with its lateness) and XLSX (one
 * sheet per section); "Back to project". Loading / not-found / error states.
 *
 * Props: none (route element; reads `:name`).
 */
import {
  AlarmClock,
  ArrowLeft,
  CalendarClock,
  CalendarDays,
  CheckCheck,
  CircleAlert,
  CircleCheck,
  Clock,
  Flag,
  FolderX,
  Info,
  ListTodo,
  MessageSquare,
  Play,
  Video,
} from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { AppUser, MeetingQuery, TimeQuery } from '@/domain/types'
import { GENERAL_SPACE, PROJECT_STATUS_BY_VALUE, colorForString } from '@/domain/constants'
import type { PersonStats, TaskLateness } from '@/domain/deadlines'
import { type ProjectReportModel, type TimelineEvent, buildProjectReport } from '@/domain/reports'
import { addDays, dateOnly, formatDateSmart, formatDateTime, formatLongDate, minDate, today as todayFn } from '@/domain/dates'
import { formatHours, pluralize } from '@/domain/format'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { downloadCsv, toCsv } from '@/lib/csv'
import { printElement } from '@/lib/print'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { downloadXlsx } from '@/lib/xlsx'
import { AvatarStack, Badge, Button, Card, EmptyState, KeyValue, ProgressRing, SegmentedControl, Skeleton, SkeletonRows } from '@/components/ui'
import { Topbar } from '@/components/layout/Topbar'
import { StatusPill } from '@/components/pickers'
import { useTaskModal } from '@/components/task/useTaskModal'
import { useMeetings } from '@/queries/useMeetings'
import { useProject } from '@/queries/useProjects'
import { useProjectTasks } from '@/queries/useTasks'
import { useTimeEntries } from '@/queries/useTimesheets'
import { useUsers } from '@/queries/useUsers'
import { ExportButtons } from './ExportButtons'
import { ReportTable, type ReportColumn } from './ReportTable'
import { StatTile } from './StatTile'
import { Donut } from './charts'
import { type ExtensionRow, projectReportSheets, taskLatenessColumns } from './exports'
import { exportFilename, formatDays, formatRate, userName } from './reportModel'
import { useCommentsFor, useLatenessContext } from './useLatenessContext'
import { useReportSort } from './useReportSort'

type DayBasis = 'calendar' | 'business'

const PRINT_ID = 'project-report'

const TIMELINE_ICON: Record<TimelineEvent['kind'], { icon: ReactNode; className: string }> = {
  planned_start: { icon: <CalendarDays />, className: 'text-brand' },
  planned_end: { icon: <Flag />, className: 'text-brand' },
  actual_start: { icon: <Play />, className: 'text-info-fg' },
  actual_end: { icon: <CheckCheck />, className: 'text-success-fg' },
  meeting: { icon: <Video />, className: 'text-text-3' },
  task_completed: { icon: <CircleCheck />, className: 'text-success-fg' },
  due_moved: { icon: <CalendarClock />, className: 'text-warning-fg' },
}

export default function ProjectReport() {
  const { name = '' } = useParams()
  const navigate = useNavigate()
  const today = todayFn()
  const [dayBasis, setDayBasis] = useLocalStorage<DayBasis>('manna-projects.reports.dayBasis', 'calendar')
  const { open: openTask } = useTaskModal()

  const projectQ = useProject(name)
  const tasksQ = useProjectTasks(name)
  const { data: users } = useUsers()
  const project = projectQ.data ?? null
  const tasks = tasksQ.data

  const taskNames = useMemo(() => (tasks ?? []).map((t) => t.name), [tasks])
  const comments = useCommentsFor(taskNames, { enabled: !!tasks })
  const timeQuery = useMemo<TimeQuery>(() => ({ project: name }), [name])
  const { data: timeEntries } = useTimeEntries(timeQuery, { enabled: !!name })
  const meetingQuery = useMemo<MeetingQuery>(() => {
    const earliest = minDate(project?.expected_start_date, ...(tasks ?? []).map((t) => dateOnly(t.creation)))
    return { from: earliest ?? addDays(today, -365), to: today }
  }, [project?.expected_start_date, tasks, today])
  const { data: meetings } = useMeetings(meetingQuery, { enabled: !!project && !!tasks })

  const sources = useMemo(
    () => ({ timeEntries, meetings, comments: comments.data, business: dayBasis === 'business' }),
    [timeEntries, meetings, comments.data, dayBasis],
  )
  const { ctx, loading: historyLoading } = useLatenessContext(tasks, sources)
  const model = useMemo(() => (project && tasks ? buildProjectReport(project, tasks, ctx) : null), [project, tasks, ctx])
  const userList = users ?? []

  if ((projectQ.isLoading && !project) || (tasksQ.isLoading && !tasks)) {
    return (
      <div className="flex min-h-0 flex-1 flex-col" aria-busy="true" data-testid="project-report-loading">
        <Topbar breadcrumb={[{ label: 'Reports', to: '/reports' }, { label: project?.project_name ?? name }]} />
        <div className="mx-auto w-full max-w-[1100px] px-6 py-6">
          <Skeleton height={120} className="mb-4 rounded-card" />
          <SkeletonRows rows={8} columns={4} />
        </div>
      </div>
    )
  }

  if (!project || !model) {
    return (
      <div className="flex min-h-0 flex-1 flex-col" data-testid="project-report-page">
        <Topbar breadcrumb={[{ label: 'Reports', to: '/reports' }, { label: name }]} />
        <EmptyState
          icon={projectQ.error || tasksQ.error ? CircleAlert : FolderX}
          title={projectQ.error || tasksQ.error ? 'The report could not load' : 'Project not found'}
          description={projectQ.error || tasksQ.error ? errorMessage(projectQ.error ?? tasksQ.error) : `${name} does not exist or you do not have access to it.`}
          action={
            <div className="flex gap-2">
              <Button
                onClick={() => {
                  void projectQ.refetch()
                  void tasksQ.refetch()
                }}
              >
                Try again
              </Button>
              <Button variant="primary" onClick={() => navigate('/reports')}>
                Back to reports
              </Button>
            </div>
          }
          className="min-h-0 flex-1"
          data-testid="project-report-not-found"
        />
      </div>
    )
  }

  const space = project.project_type ?? GENERAL_SPACE
  const status = PROJECT_STATUS_BY_VALUE[project.status]
  const { stats } = model
  const filename = exportFilename(`project-${project.name}`, today)
  const onCsv = () => downloadCsv(filename, toCsv(model.tasks, taskLatenessColumns(userList)))
  const onXlsx = () => downloadXlsx(filename, projectReportSheets(model, userList))
  const onPrint = () => printElement(PRINT_ID, { title: `${project.project_name} — completion report`, className: 'print-report' })
  const members = project.users.map((u) => ({ name: u.full_name || u.user, seed: u.user, src: u.image }))
  const dayWord = dayBasis === 'business' ? 'working days' : 'days'
  const hoursHint = stats.estimatedHours > 0 ? `of ${formatHours(stats.estimatedHours)} estimated` : 'no estimates'

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="project-report-page">
      <Topbar
        breadcrumb={[
          { label: 'Reports', to: '/reports' },
          { label: space, to: `/space/${encodeURIComponent(space)}`, color: colorForString(space) },
          { label: project.project_name, color: colorForString(project.name) },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <SegmentedControl<DayBasis>
              aria-label="Day basis"
              size="xs"
              value={dayBasis}
              onValueChange={setDayBasis}
              options={[
                { value: 'calendar', label: 'Calendar' },
                { value: 'business', label: 'Working days' },
              ]}
              data-testid="project-report-day-basis"
            />
            <ExportButtons onPrint={onPrint} onCsv={onCsv} onXlsx={onXlsx} data-testid="project-report-export" />
            <Button size="sm" leftIcon={<ArrowLeft />} onClick={() => navigate(`/project/${encodeURIComponent(project.name)}`)} data-testid="project-report-back">
              Back to project
            </Button>
          </div>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <article id={PRINT_ID} className="print-report mx-auto flex w-full max-w-[1100px] flex-col gap-5 px-6 py-6">
          <header className="flex flex-wrap items-start gap-5" data-testid="project-report-header">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-wide text-text-3">Project completion report</p>
              <h1 className="mt-0.5 flex items-center gap-2 text-2xl font-semibold tracking-tight text-text">
                <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: colorForString(project.name) }} aria-hidden="true" />
                <span className="truncate">{project.project_name}</span>
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge color={colorForString(space)}>{space}</Badge>
                {status && (
                  <Badge color={status.color} dot>
                    {status.label}
                  </Badge>
                )}
                <span className="text-xs text-text-3">
                  {project.name} · generated {formatLongDate(model.generatedAt)} · {dayWord}
                  {historyLoading ? ' · loading deadline history…' : ''}
                  {comments.skipped ? ' · comment details skipped (large project)' : ''}
                </span>
              </div>
            </div>
            <ProgressRing value={stats.percentComplete} size={76} strokeWidth={6} showValue label="Project progress" />
          </header>

          <Card className="avoid-break" data-testid="project-report-summary">
            <KeyValue
              columns={2}
              labelWidth={150}
              items={[
                { key: 'owner', label: 'Owner', value: userName(userList, project.owner) },
                {
                  key: 'members',
                  label: 'Members',
                  value:
                    members.length > 0 ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <AvatarStack users={members} max={6} size="xs" />
                        <span className="text-text-2">{members.map((m) => m.name).join(', ')}</span>
                      </span>
                    ) : (
                      <span className="text-text-3">No members</span>
                    ),
                },
                { key: 'planned', label: 'Planned', value: spanText(project.expected_start_date, project.expected_end_date, today) },
                { key: 'actual', label: 'Actual', value: spanText(stats.actualStart, stats.actualEnd, today) },
                { key: 'plannedDays', label: 'Days planned', value: <span className="tnum">{formatDays(stats.plannedDays)}</span> },
                {
                  key: 'actualDays',
                  label: 'Days worked',
                  value: (
                    <span className={cn('tnum', stats.actualDays !== null && stats.plannedDays !== null && stats.actualDays > stats.plannedDays && 'font-medium text-warning-fg')}>
                      {formatDays(stats.actualDays)}
                      {stats.actualDays !== null && stats.plannedDays !== null && stats.plannedDays > 0 && <span className="text-text-3"> ({Math.round((stats.actualDays / stats.plannedDays) * 100)}% of plan)</span>}
                    </span>
                  ),
                },
                {
                  key: 'extension',
                  label: 'Extension days',
                  value: <span className={cn('tnum', stats.extensionDays > 0 && 'font-medium text-danger-fg')}>{stats.extensionDays > 0 ? `+${stats.extensionDays} past the planned end` : stats.actualEnd ? 'Finished within the planned end' : '—'}</span>,
                },
                { key: 'onTime', label: 'On-time rate', value: <span className="tnum">{formatRate(stats.onTimeRate)}</span> },
              ]}
            />
          </Card>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8" data-testid="project-report-kpis">
            <StatTile label="Tasks" value={stats.total} icon={<ListTodo />} hint={`${stats.cancelled} cancelled`} />
            <StatTile label="Completed" value={stats.completed} tone="success" icon={<CircleCheck />} hint={`${Math.round(stats.percentComplete)}% complete`} />
            <StatTile label="Open" value={stats.open} tone={stats.open > 0 ? 'info' : 'neutral'} />
            <StatTile label="Overdue now" value={stats.overdue} tone={stats.overdue > 0 ? 'danger' : 'neutral'} icon={<AlarmClock />} />
            <StatTile label="Late tasks" value={stats.lateCount} tone={stats.lateCount > 0 ? 'danger' : 'neutral'} hint={`${pluralize(stats.totalLateDays, 'late day')} in total`} />
            <StatTile label="Deadline moves" value={stats.dueMoves} tone={stats.dueMoves > 0 ? 'warning' : 'neutral'} icon={<CalendarClock />} hint={`+${stats.extendedDays} ${dayBasis === 'business' ? 'calendar ' : ''}days extended`} />
            <StatTile label="Hours logged" value={stats.hoursLogged > 0 ? formatHours(stats.hoursLogged) : '0h'} icon={<Clock />} hint={hoursHint} />
            <StatTile label="Meetings" value={stats.meetingCount} icon={<Video />} hint={`${pluralize(stats.commentCount, 'comment')}`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="avoid-break" data-testid="project-report-status">
              <h2 className="mb-3 text-md font-semibold text-text">Tasks by status</h2>
              <Donut slices={model.byStatus.map((s) => ({ key: s.status, label: s.label, count: s.count, color: s.color }))} centerLabel="tasks" size={150} />
            </Card>
            <Card padding="none" className="avoid-break" data-testid="project-report-timeline">
              <h2 className="px-4 pb-2 pt-4 text-md font-semibold text-text">Timeline</h2>
              {model.timeline.length === 0 ? (
                <p className="px-4 pb-4 text-sm text-text-3">No dated events yet.</p>
              ) : (
                <ol className="max-h-80 overflow-y-auto px-4 pb-3">
                  {model.timeline.map((ev, i) => {
                    const meta = TIMELINE_ICON[ev.kind]
                    const openable = ev.ref && (ev.kind === 'task_completed' || ev.kind === 'due_moved')
                    return (
                      <li key={`${ev.kind}-${ev.date}-${i}`} className="flex items-start gap-3 border-b border-border py-1.5 text-sm last:border-b-0">
                        <span className="w-20 shrink-0 text-xs tnum text-text-3">{formatDateSmart(ev.date, today, false)}</span>
                        <span className={cn('inline-flex shrink-0 [&_svg]:size-3.5', meta.className)} aria-hidden="true">
                          {meta.icon}
                        </span>
                        {openable ? (
                          <button type="button" className="min-w-0 flex-1 truncate text-left text-text hover:text-brand" onClick={() => openTask(ev.ref ?? '')}>
                            {ev.label}
                          </button>
                        ) : (
                          <span className={cn('min-w-0 flex-1 truncate', ev.kind === 'meeting' ? 'text-text-2' : 'font-medium text-text')}>{ev.label}</span>
                        )}
                      </li>
                    )
                  })}
                </ol>
              )}
            </Card>
          </div>

          <LateTasksSection model={model} users={userList} today={today} onOpen={openTask} />
          <ExtensionsSection rows={model.extensions} users={userList} today={today} onOpen={openTask} />
          <PeopleSection rows={model.people} users={userList} />

          <div className="grid gap-4 lg:grid-cols-2">
            <Card padding="none" className="avoid-break" data-testid="project-report-hours">
              <h2 className="px-4 pb-2 pt-4 text-md font-semibold text-text">Hours logged by person</h2>
              {model.hoursByUser.length === 0 ? (
                <p className="px-4 pb-4 text-sm text-text-3">No time has been logged on this project.</p>
              ) : (
                <ul className="flex flex-col gap-1.5 px-4 pb-4">
                  {model.hoursByUser.map((h) => {
                    const max = model.hoursByUser[0]?.hours ?? 1
                    return (
                      <li key={h.user} className="flex items-center gap-3 text-sm">
                        <span className="w-36 shrink-0 truncate text-text">{userName(userList, h.user)}</span>
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-bg-hover">
                          <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.max(2, (h.hours / max) * 100)}%` }} />
                        </span>
                        <span className="w-16 shrink-0 text-right tnum text-text-2">{formatHours(h.hours)}</span>
                      </li>
                    )
                  })}
                  <li className="mt-1 flex items-center justify-between border-t border-border pt-2 text-xs text-text-2">
                    <span>Total</span>
                    <span className="tnum font-medium text-text">
                      {formatHours(stats.hoursLogged)}
                      {stats.estimatedHours > 0 && <span className="text-text-3"> / {formatHours(stats.estimatedHours)} estimated</span>}
                    </span>
                  </li>
                </ul>
              )}
            </Card>
            <Card padding="none" className="avoid-break" data-testid="project-report-meetings">
              <h2 className="px-4 pb-2 pt-4 text-md font-semibold text-text">Meetings held</h2>
              {model.meetings.length === 0 ? (
                <p className="px-4 pb-4 text-sm text-text-3">No meetings were recorded for this project.</p>
              ) : (
                <ul className="max-h-80 overflow-y-auto px-4 pb-3">
                  {model.meetings.map((m) => (
                    <li key={m.name} className="flex items-center gap-3 border-b border-border py-1.5 text-sm last:border-b-0">
                      <span className="w-28 shrink-0 text-xs tnum text-text-3">{formatDateTime(m.starts_on, 'd MMM yyyy, HH:mm')}</span>
                      <span className="min-w-0 flex-1 truncate text-text">{m.subject}</span>
                      {m.project === null && (
                        <Badge variant="outline" size="xs">
                          All projects
                        </Badge>
                      )}
                      <Badge variant={m.status === 'Completed' ? 'success' : m.status === 'Open' ? 'brand' : 'neutral'} size="xs">
                        {m.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {model.meetingNotes.length > 0 && (
            <Card padding="none" className="avoid-break" data-testid="project-report-notes">
              <h2 className="flex items-center gap-2 px-4 pb-2 pt-4 text-md font-semibold text-text">
                <MessageSquare className="size-4 text-brand" aria-hidden="true" /> Meeting notes
              </h2>
              <ul className="px-4 pb-3">
                {model.meetingNotes.map((n, i) => (
                  <li key={`${n.task}-${i}`} className="flex items-start gap-3 border-b border-border py-1.5 text-sm last:border-b-0">
                    <span className="w-20 shrink-0 text-xs tnum text-text-3">{n.date ? formatDateSmart(n.date, today, false) : '—'}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-text">{n.note || '(empty note)'}</span>
                      <span className="block truncate text-xs text-text-3">
                        {n.subject} · {userName(userList, n.by)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <footer className="flex items-center gap-2 text-xs text-text-3">
            <Info className="size-3.5 shrink-0" aria-hidden="true" />
            Days are {dayWord}: planned = expected start → expected end; worked = first task start (or creation) → last completion; a task is late when it was completed after its due date, or is open past it today.
          </footer>
        </article>
      </div>
    </div>
  )
}

function spanText(from: string | null, to: string | null, today: string): ReactNode {
  if (!from && !to) return <span className="text-text-3">No dates</span>
  return (
    <span className="tnum">
      {from ? formatDateSmart(from, today, false) : '…'} → {to ? formatDateSmart(to, today, false) : '…'}
    </span>
  )
}

function peopleNames(ids: string[], users: AppUser[]): string {
  return ids.map((id) => userName(users, id)).join(', ')
}

function LateTasksSection({ model, users, today, onOpen }: { model: ProjectReportModel; users: AppUser[]; today: string; onOpen: (name: string) => void }) {
  const columns = useMemo<ReportColumn<TaskLateness>[]>(
    () => [
      {
        key: 'subject',
        label: 'Task',
        sortValue: (r) => r.subject,
        width: 300,
        render: (r) => (
          <span className="block min-w-0">
            <span className="block truncate font-medium text-text">{r.subject}</span>
            <span className="block truncate text-xs text-text-3">{r.name}</span>
          </span>
        ),
      },
      {
        key: 'responsible',
        label: 'Responsible',
        sortValue: (r) => peopleNames(r.responsible, users),
        render: (r) =>
          r.responsible.length > 0 ? (
            <span className="flex items-center gap-2">
              <AvatarStack users={r.responsible.map((id) => ({ name: userName(users, id), seed: id, src: users.find((u) => u.name === id)?.user_image ?? null }))} max={3} size="xs" />
              <span className="truncate text-xs text-text-2">{peopleNames(r.responsible, users)}</span>
            </span>
          ) : (
            <span className="text-xs text-text-3">Unassigned</span>
          ),
      },
      { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <StatusPill value={r.status} variant="dot" size="xs" /> },
      { key: 'due', label: 'Due', align: 'right', sortValue: (r) => r.due, render: (r) => <span className="tnum">{r.due ? formatDateSmart(r.due, today, false) : '—'}</span> },
      { key: 'completedOn', label: 'Completed', align: 'right', sortValue: (r) => r.completedOn, render: (r) => <span className="tnum">{r.completedOn ? formatDateSmart(r.completedOn, today, false) : <span className="text-text-3">open</span>}</span> },
      { key: 'daysLate', label: 'Days late', align: 'right', sortValue: (r) => r.daysLate, defaultDir: 'desc', render: (r) => <span className="tnum font-semibold text-danger-fg">{r.daysLate ?? 0}</span> },
      {
        key: 'moves',
        label: 'Moves',
        title: 'Deadline moves (+days extended)',
        align: 'right',
        sortValue: (r) => r.extendedDays,
        defaultDir: 'desc',
        render: (r) => (r.extensionCount > 0 ? <span className="tnum">{r.extensionCount} <span className="text-warning-fg">(+{r.extendedDays}d)</span></span> : <span className="text-text-3">—</span>),
      },
    ],
    [users, today],
  )
  const { sort, onSort, apply } = useReportSort(columns, { key: 'daysLate', dir: 'desc' })
  const rows = useMemo(() => apply(model.lateTasks), [model.lateTasks, apply])
  return (
    <Card padding="none" className="avoid-break" data-testid="project-report-late">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <h2 className="text-md font-semibold text-text">Late tasks</h2>
        <span className="text-xs text-text-3">
          {rows.length} of {model.tasks.length} tasks · {model.stats.totalLateDays} late days
        </span>
      </div>
      <ReportTable<TaskLateness> columns={columns} rows={rows} rowKey={(r) => r.name} sort={sort} onSort={onSort} onRowClick={(r) => onOpen(r.name)} caption="Late tasks" empty="Every task was finished on time." />
    </Card>
  )
}

function ExtensionsSection({ rows, users, today, onOpen }: { rows: ExtensionRow[]; users: AppUser[]; today: string; onOpen: (name: string) => void }) {
  const columns = useMemo<ReportColumn<ExtensionRow>[]>(
    () => [
      { key: 'date', label: 'Moved on', sortValue: (r) => r.date, width: 130, render: (r) => <span className="tnum">{formatDateSmart(r.date, today, true)}</span> },
      {
        key: 'subject',
        label: 'Task',
        sortValue: (r) => r.subject,
        width: 260,
        render: (r) => (
          <span className="block min-w-0">
            <span className="block truncate font-medium text-text">{r.subject}</span>
            <span className="block truncate text-xs text-text-3">{r.task}</span>
          </span>
        ),
      },
      {
        key: 'move',
        label: 'From → to',
        sortValue: (r) => r.to,
        render: (r) => (
          <span className="tnum">
            {r.from ? formatDateSmart(r.from, today, false) : 'none'} → {r.to ? formatDateSmart(r.to, today, false) : 'none'}
          </span>
        ),
      },
      {
        key: 'days',
        label: 'Days',
        align: 'right',
        sortValue: (r) => r.days,
        defaultDir: 'desc',
        render: (r) => <span className={cn('tnum font-medium', r.days > 0 ? 'text-warning-fg' : r.days < 0 ? 'text-success-fg' : 'text-text-3')}>{r.days > 0 ? `+${r.days}` : r.days}</span>,
      },
      { key: 'by', label: 'By', sortValue: (r) => (r.by ? userName(users, r.by) : ''), render: (r) => (r.by ? userName(users, r.by) : <span className="text-text-3">—</span>) },
      { key: 'reason', label: 'Reason', sortValue: (r) => r.reason, render: (r) => (r.reason ? <span className="block max-w-[320px] truncate" title={r.reason}>{r.reason}</span> : <span className="text-text-3">—</span>) },
    ],
    [users, today],
  )
  const { sort, onSort, apply } = useReportSort(columns, { key: 'date', dir: 'asc' })
  const sorted = useMemo(() => apply(rows), [rows, apply])
  const extended = rows.reduce((s, r) => s + Math.max(0, r.days), 0)
  return (
    <Card padding="none" className="avoid-break" data-testid="project-report-extensions">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <h2 className="text-md font-semibold text-text">Deadline extensions</h2>
        <span className="text-xs text-text-3">
          {rows.length} {rows.length === 1 ? 'move' : 'moves'} · +{extended} days
        </span>
      </div>
      <ReportTable<ExtensionRow> columns={columns} rows={sorted} rowKey={(r) => `${r.task}-${r.date}-${r.to ?? ''}`} sort={sort} onSort={onSort} onRowClick={(r) => onOpen(r.task)} caption="Deadline extensions" empty="No deadline was moved on this project." />
    </Card>
  )
}

function PeopleSection({ rows, users }: { rows: PersonStats[]; users: AppUser[] }) {
  const columns = useMemo<ReportColumn<PersonStats>[]>(
    () => [
      {
        key: 'user',
        label: 'Person',
        sortValue: (r) => userName(users, r.user),
        width: 220,
        render: (r) => (
          <span className="flex min-w-0 items-center gap-2">
            <AvatarStack users={[{ name: userName(users, r.user), seed: r.user, src: users.find((u) => u.name === r.user)?.user_image ?? null }]} max={1} size="xs" tooltips={false} />
            <span className="truncate font-medium text-text">{userName(users, r.user)}</span>
          </span>
        ),
      },
      { key: 'assigned', label: 'Assigned', align: 'right', sortValue: (r) => r.assigned, defaultDir: 'desc', render: (r) => r.assigned },
      { key: 'completed', label: 'Done', align: 'right', sortValue: (r) => r.completed, defaultDir: 'desc', render: (r) => r.completed },
      { key: 'onTime', label: 'On time', align: 'right', sortValue: (r) => r.onTime, defaultDir: 'desc', render: (r) => r.onTime },
      { key: 'late', label: 'Late', align: 'right', sortValue: (r) => r.late, defaultDir: 'desc', render: (r) => <span className={cn(r.late > 0 && 'font-medium text-danger-fg')}>{r.late}</span> },
      { key: 'rate', label: 'On-time rate', align: 'right', sortValue: (r) => r.onTimeRate, defaultDir: 'desc', render: (r) => formatRate(r.onTimeRate) },
      { key: 'avgLate', label: 'Avg late days', align: 'right', sortValue: (r) => r.avgLate, defaultDir: 'desc', render: (r) => (r.late > 0 ? r.avgLate : '—') },
      { key: 'openOverdue', label: 'Overdue now', align: 'right', sortValue: (r) => r.openOverdue, defaultDir: 'desc', render: (r) => <span className={cn(r.openOverdue > 0 && 'font-medium text-danger-fg')}>{r.openOverdue}</span> },
      { key: 'hours', label: 'Hours', align: 'right', sortValue: (r) => r.hoursLogged, defaultDir: 'desc', render: (r) => (r.hoursLogged > 0 ? formatHours(r.hoursLogged) : '—') },
    ],
    [users],
  )
  const { sort, onSort, apply } = useReportSort(columns, { key: 'late', dir: 'desc' })
  const sorted = useMemo(() => apply(rows), [rows, apply])
  return (
    <Card padding="none" className="avoid-break" data-testid="project-report-people">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <h2 className="text-md font-semibold text-text">People</h2>
        <span className="text-xs text-text-3">{rows.length} involved</span>
      </div>
      <ReportTable<PersonStats> columns={columns} rows={sorted} rowKey={(r) => r.user} sort={sort} onSort={onSort} caption="People performance on this project" empty="Nobody has worked on this project yet." />
    </Card>
  )
}
