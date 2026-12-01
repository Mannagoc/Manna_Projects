/**
 * ProjectsReport — the Projects tab of `/reports`: one sortable row per
 * project (`projectStats`: % complete, open / overdue / completed, planned vs
 * actual days, extension days, late tasks, on-time rate) with status, space
 * and search filters, a totals footer and Print · CSV · XLSX export. Project
 * names link to the printable completion report.
 *
 * Props: `projects`, `spaces`, `tasks` (closed included), `ctx`
 * (LatenessContext), `today`, `historyLoading?`.
 */
import { FolderKanban } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Project, Space, Task } from '@/domain/types'
import { PROJECT_STATUSES, PROJECT_STATUS_BY_VALUE, colorForString } from '@/domain/constants'
import type { LatenessContext } from '@/domain/deadlines'
import { formatDateSmart } from '@/domain/dates'
import { formatHours } from '@/domain/format'
import { cn } from '@/lib/cn'
import { downloadCsv, toCsv } from '@/lib/csv'
import { printElement } from '@/lib/print'
import { downloadXlsx } from '@/lib/xlsx'
import { Badge, ProgressBar, SearchInput, Select, Tooltip } from '@/components/ui'
import { ExportButtons } from './ExportButtons'
import { ReportTable, type ReportColumn } from './ReportTable'
import { projectsExportColumns, toSheet } from './exports'
import { useReportSort } from './useReportSort'
import {
  DEFAULT_PROJECT_FILTERS,
  PROJECT_STATUS_OPTIONS,
  type ProjectRow,
  type ProjectRowFilters,
  type ProjectStatusFilter,
  buildProjectRows,
  exportFilename,
  filterProjectRows,
  formatDays,
  formatRate,
  projectTotals,
} from './reportModel'

export interface ProjectsReportProps {
  projects: Project[]
  spaces: Space[]
  tasks: Task[]
  ctx: LatenessContext
  today: string
  historyLoading?: boolean
}

const PRINT_ID = 'reports-tab-projects'

const num = (n: number, tone?: 'danger' | 'warning' | 'success') => (
  <span className={cn('tnum', n > 0 && tone === 'danger' && 'font-medium text-danger-fg', n > 0 && tone === 'warning' && 'font-medium text-warning-fg', tone === 'success' && 'text-success-fg')}>{n}</span>
)

function useColumns(today: string, dayBasis: 'calendar' | 'business'): ReportColumn<ProjectRow>[] {
  return useMemo<ReportColumn<ProjectRow>[]>(
    () => [
      {
        key: 'title',
        label: 'Project',
        sortValue: (r) => r.title,
        width: 260,
        render: (r) => (
          <Link to={`/reports/project/${encodeURIComponent(r.name)}`} className="group/link flex min-w-0 items-center gap-2 outline-none focus-visible:outline-2 focus-visible:outline-brand" data-testid={`report-project-link-${r.name}`}>
            <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: colorForString(r.name) }} aria-hidden="true" />
            <span className="min-w-0">
              <span className="block truncate font-medium text-text group-hover/link:text-brand">{r.title}</span>
              <span className="block truncate text-xs text-text-3">
                {r.name}
                {r.project.expected_end_date ? ` · due ${formatDateSmart(r.project.expected_end_date, today, false)}` : ''}
              </span>
            </span>
          </Link>
        ),
      },
      {
        key: 'space',
        label: 'Space',
        sortValue: (r) => r.space,
        render: (r) => (
          <Badge color={colorForString(r.space)} size="sm">
            {r.space}
          </Badge>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        sortValue: (r) => PROJECT_STATUSES.findIndex((s) => s.value === r.status),
        render: (r) => (
          <Badge color={PROJECT_STATUS_BY_VALUE[r.status]?.color} dot>
            {r.statusLabel}
          </Badge>
        ),
      },
      {
        key: 'pct',
        label: '% complete',
        sortValue: (r) => r.stats.percentComplete,
        defaultDir: 'desc',
        width: 150,
        render: (r) => <ProgressBar value={r.stats.percentComplete} size="xs" showValue label={`${r.title} progress`} className="w-32" />,
      },
      { key: 'open', label: 'Open', align: 'right', sortValue: (r) => r.stats.open, defaultDir: 'desc', render: (r) => num(r.stats.open) },
      { key: 'overdue', label: 'Overdue', align: 'right', sortValue: (r) => r.stats.overdue, defaultDir: 'desc', render: (r) => num(r.stats.overdue, 'danger') },
      { key: 'completed', label: 'Done', align: 'right', sortValue: (r) => r.stats.completed, defaultDir: 'desc', render: (r) => num(r.stats.completed) },
      {
        key: 'plannedDays',
        label: 'Planned days',
        title: `Planned ${dayBasis} days: expected start → expected end`,
        align: 'right',
        sortValue: (r) => r.stats.plannedDays,
        defaultDir: 'desc',
        render: (r) => <span className="tnum">{formatDays(r.stats.plannedDays)}</span>,
      },
      {
        key: 'actualDays',
        label: 'Actual days',
        title: `Actual ${dayBasis} days: first task start → last completion`,
        align: 'right',
        sortValue: (r) => r.stats.actualDays,
        defaultDir: 'desc',
        render: (r) => <span className={cn('tnum', r.stats.actualDays !== null && r.stats.plannedDays !== null && r.stats.actualDays > r.stats.plannedDays && 'font-medium text-warning-fg')}>{formatDays(r.stats.actualDays)}</span>,
      },
      {
        key: 'extensionDays',
        label: 'Extension',
        title: 'Days the last completion ran past the planned end',
        align: 'right',
        sortValue: (r) => r.stats.extensionDays,
        defaultDir: 'desc',
        render: (r) => num(r.stats.extensionDays, 'warning'),
      },
      {
        key: 'lateCount',
        label: 'Late tasks',
        title: 'Tasks completed late or overdue now',
        align: 'right',
        sortValue: (r) => r.stats.lateCount,
        defaultDir: 'desc',
        render: (r) => (
          <Tooltip content={r.stats.totalLateDays > 0 ? `${r.stats.totalLateDays} late days in total · ${r.stats.dueMoves} deadline moves (+${r.stats.extendedDays}d)` : undefined}>
            <span>{num(r.stats.lateCount, 'danger')}</span>
          </Tooltip>
        ),
      },
      {
        key: 'onTimeRate',
        label: 'On time',
        title: 'Share of completed tasks (with a due date) finished on time',
        align: 'right',
        sortValue: (r) => r.stats.onTimeRate,
        defaultDir: 'desc',
        render: (r) => <span className={cn('tnum', r.stats.onTimeRate !== null && (r.stats.onTimeRate >= 0.8 ? 'text-success-fg' : r.stats.onTimeRate < 0.5 ? 'text-danger-fg' : 'text-warning-fg'))}>{formatRate(r.stats.onTimeRate)}</span>,
      },
      {
        key: 'hours',
        label: 'Hours',
        title: 'Hours logged / estimated',
        align: 'right',
        sortValue: (r) => r.stats.hoursLogged,
        defaultDir: 'desc',
        render: (r) => (
          <span className="tnum text-text-2">
            {r.stats.hoursLogged > 0 ? formatHours(r.stats.hoursLogged) : '—'}
            {r.stats.estimatedHours > 0 && <span className="text-text-3"> / {formatHours(r.stats.estimatedHours)}</span>}
          </span>
        ),
      },
    ],
    [today, dayBasis],
  )
}

export function ProjectsReport({ projects, spaces, tasks, ctx, today, historyLoading }: ProjectsReportProps) {
  const [filters, setFilters] = useState<ProjectRowFilters>(DEFAULT_PROJECT_FILTERS)
  const dayBasis = ctx.business ? 'business' : 'calendar'
  const columns = useColumns(today, dayBasis)
  const { sort, onSort, apply } = useReportSort(columns, { key: 'title', dir: 'asc' })

  const rows = useMemo(() => buildProjectRows(projects, tasks, ctx), [projects, tasks, ctx])
  const shown = useMemo(() => apply(filterProjectRows(rows, filters)), [rows, filters, apply])
  const totals = useMemo(() => projectTotals(shown), [shown])

  const spaceOptions = useMemo(() => {
    const names = new Set<string>(spaces.map((s) => s.name))
    for (const r of rows) names.add(r.space)
    return [{ value: 'all', label: 'All spaces' }, ...[...names].sort((a, b) => a.localeCompare(b)).map((s) => ({ value: s, label: s }))]
  }, [spaces, rows])

  const exportCols = useMemo(() => projectsExportColumns(), [])
  const filename = exportFilename('projects', today)
  const onCsv = () => downloadCsv(filename, toCsv(shown, exportCols))
  const onXlsx = () => downloadXlsx(filename, [toSheet('Projects', shown, exportCols)])
  const onPrint = () => printElement(PRINT_ID, { title: `Projects report ${today}`, className: 'print-report' })

  return (
    <section id={PRINT_ID} className="flex flex-col gap-4" data-testid="reports-tab-projects" aria-label="Projects report">
      <h1 className="hidden print-only text-xl font-semibold">Projects report — {formatDateSmart(today, today, false)}</h1>
      <div className="flex flex-wrap items-center gap-2" data-no-print>
        <SearchInput value={filters.search} onValueChange={(v) => setFilters((f) => ({ ...f, search: v }))} placeholder="Find a project…" size="sm" wrapperClassName="w-56" data-testid="reports-projects-search" />
        <Select
          value={filters.status}
          onValueChange={(v) => setFilters((f) => ({ ...f, status: v as ProjectStatusFilter }))}
          options={PROJECT_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          aria-label="Project status"
          className="w-36"
          data-testid="reports-projects-status"
        />
        <Select value={filters.space} onValueChange={(v) => setFilters((f) => ({ ...f, space: v }))} options={spaceOptions} aria-label="Space" className="w-40" data-testid="reports-projects-space" />
        <span className="text-xs text-text-3">
          {shown.length} of {rows.length} projects
          {historyLoading ? ' · loading deadline history…' : ''}
        </span>
        <ExportButtons className="ml-auto" onPrint={onPrint} onCsv={onCsv} onXlsx={onXlsx} disabled={shown.length === 0} data-testid="reports-projects-export" />
      </div>

      <div className="rounded-card border border-border bg-bg-elevated shadow-card">
        <ReportTable<ProjectRow>
          columns={columns}
          rows={shown}
          rowKey={(r) => r.name}
          sort={sort}
          onSort={onSort}
          caption="Projects with completion and lateness statistics"
          empty={
            <span className="inline-flex flex-col items-center gap-1">
              <FolderKanban className="size-5 text-text-3" aria-hidden="true" />
              {rows.length === 0 ? 'No projects yet.' : 'No projects match these filters.'}
            </span>
          }
          footer={
            shown.length > 0 ? (
              <tr>
                <td className="h-9 px-2" colSpan={3}>
                  Totals · {totals.projects} {totals.projects === 1 ? 'project' : 'projects'} · {totals.total} tasks
                </td>
                <td className="h-9 px-2" />
                <td className="h-9 px-2 text-right tnum">{totals.open}</td>
                <td className="h-9 px-2 text-right tnum text-danger-fg">{totals.overdue}</td>
                <td className="h-9 px-2 text-right tnum">{totals.completed}</td>
                <td className="h-9 px-2" colSpan={2} />
                <td className="h-9 px-2 text-right tnum">{totals.extensionDays}</td>
                <td className="h-9 px-2 text-right tnum text-danger-fg">{totals.lateCount}</td>
                <td className="h-9 px-2 text-right tnum">{formatRate(totals.onTimeRate)}</td>
                <td className="h-9 px-2 text-right tnum">{totals.hoursLogged > 0 ? formatHours(totals.hoursLogged) : '—'}</td>
              </tr>
            ) : undefined
          }
          data-testid="reports-projects-table"
        />
      </div>
      <p className="text-xs text-text-3" data-no-print>
        Days are {dayBasis} days. Planned = expected start → expected end; actual = first task start (or creation) → last completion; extension = days the last completion ran past the planned end.
      </p>
    </section>
  )
}

export default ProjectsReport
