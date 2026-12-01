/**
 * PeopleReport — the People tab of `/reports`: per-person performance for a
 * date range (default last 30 days) and an optional project. Totals strip,
 * performance cards, "on time vs late" and "late days" charts, a sortable
 * table and, for the selected person, the list of their late / overdue tasks
 * (click opens the task). Print · CSV · XLSX export the table.
 *
 * Props: `users`, `projects`, `tasks` (closed included), `baseCtx`
 * (LatenessContext without a window), `today`.
 */
import { AlarmClock, CircleCheck, Clock, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AppUser, Project, Task, TimeQuery } from '@/domain/types'
import type { LatenessContext } from '@/domain/deadlines'
import { type PeopleReportRow, buildPeopleReport } from '@/domain/reports'
import { formatDateSmart, formatLongDate } from '@/domain/dates'
import { formatHours } from '@/domain/format'
import { cn } from '@/lib/cn'
import { downloadCsv, toCsv } from '@/lib/csv'
import { printElement } from '@/lib/print'
import { downloadXlsx } from '@/lib/xlsx'
import { Avatar, Card, EmptyState, ProgressRing, Select } from '@/components/ui'
import { DatePicker, ProjectPicker, StatusPill } from '@/components/pickers'
import { useTaskModal } from '@/components/task/useTaskModal'
import { useTimeEntries } from '@/queries/useTimesheets'
import { ExportButtons } from './ExportButtons'
import { ReportTable, type ReportColumn } from './ReportTable'
import { StatTile } from './StatTile'
import { AXIS_LINE, AXIS_TICK, CURSOR_FILL, GRID_STROKE, SERIES, barChartHeight, shortName } from './chartTheme'
import { ChartCard, ChartTooltip } from './charts'
import { useReportSort } from './useReportSort'
import { peopleExportColumns, toSheet } from './exports'
import { RANGE_PRESETS, type RangePreset, exportFilename, formatRate, presetRange, tasksInProject } from './reportModel'

export interface PeopleReportProps {
  users: AppUser[]
  projects: Project[]
  tasks: Task[]
  baseCtx: LatenessContext
  today: string
}

const PRINT_ID = 'reports-tab-people'

function rateTone(rate: number | null): 'success' | 'warning' | 'danger' | 'neutral' {
  if (rate === null) return 'neutral'
  return rate >= 0.8 ? 'success' : rate >= 0.5 ? 'warning' : 'danger'
}

const RATE_HEX: Record<ReturnType<typeof rateTone>, string> = { success: SERIES.onTime, warning: SERIES.review, danger: SERIES.late, neutral: SERIES.open }
const RATE_CLASS: Record<ReturnType<typeof rateTone>, string> = { success: 'text-success-fg', warning: 'text-warning-fg', danger: 'text-danger-fg', neutral: 'text-text-3' }

function useColumns(userMap: Map<string, AppUser>): ReportColumn<PeopleReportRow>[] {
  return useMemo<ReportColumn<PeopleReportRow>[]>(
    () => [
      {
        key: 'name',
        label: 'Person',
        sortValue: (r) => r.full_name,
        width: 220,
        render: (r) => (
          <span className="flex min-w-0 items-center gap-2">
            <Avatar name={r.full_name} seed={r.user} src={userMap.get(r.user)?.user_image} size="xs" />
            <span className="truncate font-medium text-text">{r.full_name}</span>
          </span>
        ),
      },
      { key: 'assigned', label: 'Assigned', align: 'right', sortValue: (r) => r.assigned, defaultDir: 'desc', render: (r) => r.assigned },
      { key: 'completed', label: 'Done', align: 'right', sortValue: (r) => r.completed, defaultDir: 'desc', render: (r) => r.completed },
      { key: 'onTime', label: 'On time', align: 'right', sortValue: (r) => r.onTime, defaultDir: 'desc', render: (r) => <span className={cn(r.onTime > 0 && 'text-success-fg')}>{r.onTime}</span> },
      { key: 'late', label: 'Late', align: 'right', sortValue: (r) => r.late, defaultDir: 'desc', render: (r) => <span className={cn(r.late > 0 && 'font-medium text-danger-fg')}>{r.late}</span> },
      {
        key: 'onTimeRate',
        label: 'On-time rate',
        align: 'right',
        sortValue: (r) => r.onTimeRate,
        defaultDir: 'desc',
        render: (r) => <span className={RATE_CLASS[rateTone(r.onTimeRate)]}>{formatRate(r.onTimeRate)}</span>,
      },
      { key: 'avgLate', label: 'Avg late days', align: 'right', sortValue: (r) => r.avgLate, defaultDir: 'desc', render: (r) => (r.late > 0 ? r.avgLate : '—') },
      { key: 'maxLate', label: 'Max late', align: 'right', sortValue: (r) => r.maxLate, defaultDir: 'desc', render: (r) => (r.late > 0 ? r.maxLate : '—') },
      { key: 'lateDays', label: 'Late days', align: 'right', sortValue: (r) => r.lateDays, defaultDir: 'desc', render: (r) => <span className={cn(r.lateDays > 0 && 'text-danger-fg')}>{r.lateDays}</span> },
      { key: 'openOverdue', label: 'Open overdue', align: 'right', sortValue: (r) => r.openOverdue, defaultDir: 'desc', render: (r) => <span className={cn(r.openOverdue > 0 && 'font-medium text-danger-fg')}>{r.openOverdue}</span> },
      { key: 'hoursLogged', label: 'Hours logged', align: 'right', sortValue: (r) => r.hoursLogged, defaultDir: 'desc', render: (r) => (r.hoursLogged > 0 ? formatHours(r.hoursLogged) : '—') },
      { key: 'openHours', label: 'Open estimate', align: 'right', sortValue: (r) => r.openHours, defaultDir: 'desc', render: (r) => (r.openHours > 0 ? formatHours(r.openHours) : '—') },
    ],
    [userMap],
  )
}

export function PeopleReport({ users, projects, tasks, baseCtx, today }: PeopleReportProps) {
  const [preset, setPreset] = useState<RangePreset>('30d')
  const [custom, setCustom] = useState<{ from: string | null; to: string | null }>(() => presetRange('30d', today))
  const [project, setProject] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const { open: openTask } = useTaskModal()

  const range = preset === 'custom' ? custom : presetRange(preset, today)
  const setRange = (next: { from: string | null; to: string | null }) => {
    setCustom(next)
    setPreset('custom')
  }
  const timeQuery = useMemo<TimeQuery>(() => {
    const q: TimeQuery = {}
    if (range.from) q.from = range.from
    if (range.to) q.to = range.to
    if (project) q.project = project
    return q
  }, [range.from, range.to, project])
  const { data: timeEntries, isLoading: timeLoading } = useTimeEntries(timeQuery)

  const scoped = useMemo(() => tasksInProject(tasks, project), [tasks, project])
  const ctx = useMemo<LatenessContext>(
    () => ({ ...baseCtx, timeEntries: timeEntries ?? [], from: range.from ?? undefined, to: range.to ?? undefined }),
    [baseCtx, timeEntries, range.from, range.to],
  )
  const report = useMemo(() => buildPeopleReport(users, scoped, ctx), [users, scoped, ctx])
  const userMap = useMemo(() => new Map(users.map((u) => [u.name, u])), [users])
  const taskMap = useMemo(() => new Map(scoped.map((t) => [t.name, t])), [scoped])
  const columns = useColumns(userMap)
  const { sort, onSort, apply } = useReportSort(columns, { key: 'lateDays', dir: 'desc' })
  const rows = useMemo(() => apply(report.rows), [report.rows, apply])
  const selectedRow = selected ? report.rows.find((r) => r.user === selected) : undefined

  const exportCols = useMemo(() => peopleExportColumns(), [])
  const filename = exportFilename(`people-${range.from ?? 'all'}-${range.to ?? 'all'}`, today)
  const onCsv = () => downloadCsv(filename, toCsv(rows, exportCols))
  const onXlsx = () => downloadXlsx(filename, [toSheet('People', rows, exportCols)])
  const onPrint = () => printElement(PRINT_ID, { title: `People report ${today}`, className: 'print-report' })

  const rangeLabel = range.from && range.to ? `${formatLongDate(range.from)} – ${formatLongDate(range.to)}` : 'All time'
  const projectLabel = project ? (projects.find((p) => p.name === project)?.project_name ?? project) : 'All projects'
  const chartRows = report.charts.completedByPerson.filter((r) => r.onTime + r.late > 0)
  const lateDaysRows = report.charts.lateDaysByPerson.filter((r) => r.value > 0)

  return (
    <section id={PRINT_ID} className="flex flex-col gap-4" data-testid="reports-tab-people" aria-label="People performance report">
      <h1 className="hidden print-only text-xl font-semibold">
        People performance — {rangeLabel} · {projectLabel}
      </h1>
      <div className="flex flex-wrap items-center gap-2" data-no-print>
        <Select value={preset} onValueChange={(v) => setPreset(v as RangePreset)} options={RANGE_PRESETS.map((p) => ({ value: p.value, label: p.label }))} aria-label="Date range" className="w-36" data-testid="reports-people-preset" />
        <span className="inline-flex h-7 items-center gap-0.5 rounded-control border border-border bg-bg px-1">
          <DatePicker value={range.from} onChange={(v) => setRange({ from: v, to: range.to })} withTime={false} label="From" placeholder="From" clearable data-testid="reports-people-from" />
          <span className="text-xs text-text-3">→</span>
          <DatePicker value={range.to} onChange={(v) => setRange({ from: range.from, to: v })} withTime={false} label="To" placeholder="To" clearable data-testid="reports-people-to" />
        </span>
        <span className="inline-flex h-7 items-center rounded-control border border-border bg-bg px-0.5">
          <ProjectPicker value={project} onChange={setProject} projects={projects} allowNone placeholder="All projects" data-testid="reports-people-project" />
        </span>
        <span className="text-xs text-text-3">
          {report.rows.length} {report.rows.length === 1 ? 'person' : 'people'}
          {timeLoading ? ' · loading hours…' : ''}
        </span>
        <ExportButtons className="ml-auto" onPrint={onPrint} onCsv={onCsv} onXlsx={onXlsx} disabled={rows.length === 0} data-testid="reports-people-export" />
      </div>
      <p className="hidden print-only text-sm text-text-2">Generated {formatLongDate(today)}.</p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-testid="reports-people-totals">
        <StatTile label="Completed" value={report.totals.completed} icon={<CircleCheck />} hint={rangeLabel} />
        <StatTile label="On-time rate" value={formatRate(report.totals.onTimeRate)} tone={rateTone(report.totals.onTimeRate)} hint={`${report.totals.onTime} on time · ${report.totals.late} late`} />
        <StatTile label="Late completions" value={report.totals.late} tone={report.totals.late > 0 ? 'danger' : 'neutral'} />
        <StatTile label="Late days" value={report.totals.lateDays} tone={report.totals.lateDays > 0 ? 'danger' : 'neutral'} hint="Sum over late completions" />
        <StatTile label="Open overdue" value={report.totals.openOverdue} tone={report.totals.openOverdue > 0 ? 'warning' : 'neutral'} icon={<AlarmClock />} hint="As of today" />
        <StatTile label="Hours logged" value={report.totals.hoursLogged > 0 ? formatHours(report.totals.hoursLogged) : '0h'} icon={<Clock />} />
      </div>

      {report.rows.length === 0 ? (
        <Card>
          <EmptyState icon={Users} title="No activity in this range" description="Nobody completed a task, logged hours or has overdue work in the selected window. Widen the range or pick another project." />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard
              title="On time vs late"
              description="Completed tasks per person in the range"
              legend={[
                { label: 'On time', color: SERIES.onTime },
                { label: 'Late', color: SERIES.late },
              ]}
              data-testid="reports-people-chart-ontime"
            >
              {chartRows.length === 0 ? (
                <p className="px-2 py-8 text-center text-sm text-text-3">No completed tasks with a due date in this range.</p>
              ) : (
                <ResponsiveContainer width="100%" height={barChartHeight(chartRows.length)}>
                  <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap={6}>
                    <CartesianGrid stroke={GRID_STROKE} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
                    <YAxis type="category" dataKey="label" width={110} tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v: string) => shortName(v)} />
                    <Tooltip cursor={CURSOR_FILL} content={<ChartTooltip total />} />
                    <Bar dataKey="onTime" name="On time" stackId="a" fill={SERIES.onTime} isAnimationActive={false} />
                    <Bar dataKey="late" name="Late" stackId="a" fill={SERIES.late} radius={[0, 3, 3, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
            <ChartCard title="Late days per person" description="Days past due, summed over late completions" data-testid="reports-people-chart-latedays">
              {lateDaysRows.length === 0 ? (
                <p className="px-2 py-8 text-center text-sm text-text-3">Nothing was completed late in this range.</p>
              ) : (
                <ResponsiveContainer width="100%" height={barChartHeight(lateDaysRows.length)}>
                  <BarChart data={lateDaysRows} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap={6}>
                    <CartesianGrid stroke={GRID_STROKE} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
                    <YAxis type="category" dataKey="label" width={110} tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v: string) => shortName(v)} />
                    <Tooltip cursor={CURSOR_FILL} content={<ChartTooltip format={(v) => `${v} ${v === 1 ? 'day' : 'days'}`} />} />
                    <Bar dataKey="value" name="Late days" fill={SERIES.late} radius={[0, 3, 3, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="reports-people-cards">
            {report.rows.map((r) => (
              <PersonCard key={r.user} row={r} user={userMap.get(r.user)} selected={selected === r.user} onSelect={() => setSelected((s) => (s === r.user ? null : r.user))} />
            ))}
          </div>

          {selectedRow && (
            <Card padding="none" data-testid="reports-people-detail">
              <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3">
                <h3 className="flex items-center gap-2 text-md font-semibold text-text">
                  <Avatar name={selectedRow.full_name} seed={selectedRow.user} src={userMap.get(selectedRow.user)?.user_image} size="xs" />
                  {selectedRow.full_name} — late and overdue tasks
                </h3>
                <button type="button" className="text-xs text-text-2 hover:text-text" onClick={() => setSelected(null)} data-no-print>
                  Close
                </button>
              </div>
              {selectedRow.lateTasks.length === 0 && selectedRow.overdueTasks.length === 0 ? (
                <p className="px-4 pb-4 text-sm text-text-3">Nothing late or overdue — every task was finished on time.</p>
              ) : (
                <ul className="flex flex-col pb-2">
                  {[...selectedRow.overdueTasks, ...selectedRow.lateTasks].map((name) => {
                    const t = taskMap.get(name)
                    if (!t) return null
                    const projectName = projects.find((p) => p.name === t.project)?.project_name ?? t.project ?? ''
                    const due = t.exp_end_date ? formatDateSmart(t.exp_end_date, today, false) : 'no due date'
                    const done = t.completed_on ? formatDateSmart(t.completed_on, today, false) : null
                    return (
                      <li key={name}>
                        <button type="button" onClick={() => openTask(name)} className="flex w-full items-center gap-3 px-4 py-1.5 text-left row-hover" data-testid={`reports-people-task-${name}`}>
                          <StatusPill value={t.status} variant="dot" showLabel={false} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm text-text">{t.subject}</span>
                            <span className="block truncate text-xs text-text-3">{projectName}</span>
                          </span>
                          <span className="shrink-0 text-xs tnum text-text-2">
                            due {due}
                            {done ? ` · done ${done}` : ''}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          )}

          <div className="rounded-card border border-border bg-bg-elevated shadow-card">
            <ReportTable<PeopleReportRow>
              columns={columns}
              rows={rows}
              rowKey={(r) => r.user}
              sort={sort}
              onSort={onSort}
              onRowClick={(r) => setSelected((s) => (s === r.user ? null : r.user))}
              rowClassName={(r) => (r.user === selected ? 'bg-brand-soft/60' : undefined)}
              caption="People performance"
              data-testid="reports-people-table"
            />
          </div>
        </>
      )}
    </section>
  )
}

function PersonCard({ row, user, selected, onSelect }: { row: PeopleReportRow; user: AppUser | undefined; selected: boolean; onSelect: () => void }) {
  const tone = rateTone(row.onTimeRate)
  return (
    <Card interactive selected={selected} padding="sm" onClick={onSelect} role="button" aria-pressed={selected} aria-label={`${row.full_name}: show late tasks`} className="flex items-center gap-3" data-testid={`reports-person-${row.user}`}>
      <Avatar name={row.full_name} seed={row.user} src={user?.user_image} size="md" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-text">{row.full_name}</div>
        <dl className="mt-1 grid grid-cols-3 gap-x-3 gap-y-0.5 text-xs">
          <div>
            <dt className="text-text-3">Assigned</dt>
            <dd className="tnum font-medium text-text">{row.assigned}</dd>
          </div>
          <div>
            <dt className="text-text-3">Done</dt>
            <dd className="tnum font-medium text-text">{row.completed}</dd>
          </div>
          <div>
            <dt className="text-text-3">Hours</dt>
            <dd className="tnum font-medium text-text">{row.hoursLogged > 0 ? formatHours(row.hoursLogged) : '—'}</dd>
          </div>
          <div>
            <dt className="text-text-3">Late</dt>
            <dd className={cn('tnum font-medium', row.late > 0 ? 'text-danger-fg' : 'text-text')}>{row.late}</dd>
          </div>
          <div>
            <dt className="text-text-3">Avg late</dt>
            <dd className="tnum font-medium text-text">{row.late > 0 ? `${row.avgLate}d` : '—'}</dd>
          </div>
          <div>
            <dt className="text-text-3">Overdue</dt>
            <dd className={cn('tnum font-medium', row.openOverdue > 0 ? 'text-danger-fg' : 'text-text')}>{row.openOverdue}</dd>
          </div>
        </dl>
      </div>
      <ProgressRing value={row.onTimeRate === null ? 0 : row.onTimeRate * 100} size={48} strokeWidth={4} color={RATE_HEX[tone]} label={`${row.full_name} on-time rate`}>
        <span className="text-xs">{row.onTimeRate === null ? '—' : formatRate(row.onTimeRate)}</span>
      </ProgressRing>
    </Card>
  )
}

export default PeopleReport
