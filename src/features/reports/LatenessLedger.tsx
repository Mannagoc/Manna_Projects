/**
 * LatenessLedger — the Lateness ledger tab of `/reports`: every task that was
 * completed late, is overdue now, or had its deadline moved
 * (`buildLatenessLedger`), with project / person / kind / date filters,
 * sortable columns and Print · CSV · XLSX export. Clicking a row opens the
 * task.
 *
 * Props: `tasks` (closed included), `projects`, `users`, `ctx`
 * (LatenessContext), `today`, `historyEnabled` (deadline history is read for
 * editors only).
 */
import { Info, ListChecks } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { AppUser, Project, Task } from '@/domain/types'
import type { LatenessContext } from '@/domain/deadlines'
import { type LatenessLedgerRow, buildLatenessLedger } from '@/domain/reports'
import { formatDateSmart, formatLongDate } from '@/domain/dates'
import { colorForString } from '@/domain/constants'
import { cn } from '@/lib/cn'
import { downloadCsv, toCsv } from '@/lib/csv'
import { printElement } from '@/lib/print'
import { downloadXlsx } from '@/lib/xlsx'
import { AvatarStack, Badge, Button, Select, Tooltip } from '@/components/ui'
import { DatePicker, ProjectPicker, StatusPill } from '@/components/pickers'
import { useTaskModal } from '@/components/task/useTaskModal'
import { ExportButtons } from './ExportButtons'
import { ReportTable, type ReportColumn } from './ReportTable'
import { ledgerExport, toSheet } from './exports'
import { useReportSort } from './useReportSort'
import { DEFAULT_LEDGER_FILTERS, LEDGER_KIND_LABEL, LEDGER_KIND_OPTIONS, type LedgerFilters, type LedgerKindFilter, exportFilename, filterLedger } from './reportModel'

export interface LatenessLedgerProps {
  tasks: Task[]
  projects: Project[]
  users: AppUser[]
  ctx: LatenessContext
  today: string
  historyEnabled: boolean
}

const PRINT_ID = 'reports-tab-ledger'

const KIND_VARIANT: Record<LatenessLedgerRow['kind'], 'danger' | 'warning' | 'info'> = { late: 'danger', overdue: 'warning', extended: 'info' }

function useColumns(userMap: Map<string, AppUser>, today: string): ReportColumn<LatenessLedgerRow>[] {
  return useMemo<ReportColumn<LatenessLedgerRow>[]>(
    () => [
      {
        key: 'subject',
        label: 'Task',
        sortValue: (r) => r.subject,
        width: 280,
        render: (r) => (
          <span className="block min-w-0">
            <span className="block truncate font-medium text-text">{r.subject}</span>
            <span className="block truncate text-xs text-text-3">{r.task}</span>
          </span>
        ),
      },
      {
        key: 'project',
        label: 'Project',
        sortValue: (r) => r.projectName,
        render: (r) =>
          r.project ? (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className="size-2 shrink-0 rounded-sm" style={{ backgroundColor: colorForString(r.project) }} aria-hidden="true" />
              <span className="truncate">{r.projectName}</span>
            </span>
          ) : (
            <span className="text-text-3">—</span>
          ),
      },
      {
        key: 'kind',
        label: 'Kind',
        sortValue: (r) => r.kind,
        render: (r) => (
          <Badge variant={KIND_VARIANT[r.kind]} size="sm">
            {LEDGER_KIND_LABEL[r.kind]}
          </Badge>
        ),
      },
      { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <StatusPill value={r.status} variant="dot" size="xs" /> },
      {
        key: 'responsible',
        label: 'Responsible',
        sortValue: (r) => r.responsible.map((u) => userMap.get(u)?.full_name ?? u).join(', '),
        render: (r) =>
          r.responsible.length > 0 ? (
            <AvatarStack users={r.responsible.map((u) => ({ name: userMap.get(u)?.full_name ?? u, seed: u, src: userMap.get(u)?.user_image ?? null }))} max={3} size="xs" />
          ) : (
            <span className="text-xs text-text-3">Unassigned</span>
          ),
      },
      {
        key: 'originalDue',
        label: 'Original due',
        align: 'right',
        sortValue: (r) => r.originalDue,
        render: (r) => <span className={cn('tnum', r.originalDue && r.originalDue !== r.due && 'text-text-3 line-through')}>{r.originalDue ? formatDateSmart(r.originalDue, today, false) : '—'}</span>,
      },
      {
        key: 'due',
        label: 'Current due',
        align: 'right',
        sortValue: (r) => r.due,
        render: (r) => <span className={cn('tnum', r.kind === 'overdue' && 'font-medium text-danger-fg')}>{r.due ? formatDateSmart(r.due, today, false) : '—'}</span>,
      },
      {
        key: 'moves',
        label: 'Moves',
        title: 'Deadline moves (days extended)',
        align: 'right',
        sortValue: (r) => r.extendedDays,
        defaultDir: 'desc',
        render: (r) =>
          r.extensionCount > 0 || r.lastMove ? (
            <Tooltip
              content={
                r.reasons.length > 0 ? (
                  <span className="block max-w-xs">
                    {r.reasons.map((reason, i) => (
                      <span key={i} className="block">
                        • {reason}
                      </span>
                    ))}
                  </span>
                ) : r.lastMove ? (
                  `Last move ${formatLongDate(r.lastMove.date)}${r.lastMove.by ? ` by ${userMap.get(r.lastMove.by)?.full_name ?? r.lastMove.by}` : ''}`
                ) : undefined
              }
            >
              <span className="tnum">
                {r.extensionCount}
                {r.extendedDays > 0 && <span className="text-warning-fg"> (+{r.extendedDays}d)</span>}
              </span>
            </Tooltip>
          ) : (
            <span className="text-text-3">—</span>
          ),
      },
      {
        key: 'completedOn',
        label: 'Completed',
        align: 'right',
        sortValue: (r) => r.completedOn,
        defaultDir: 'desc',
        render: (r) => <span className="tnum">{r.completedOn ? formatDateSmart(r.completedOn, today, false) : '—'}</span>,
      },
      {
        key: 'daysLate',
        label: 'Days late',
        align: 'right',
        sortValue: (r) => r.daysLate,
        defaultDir: 'desc',
        render: (r) => <span className={cn('tnum', r.daysLate > 0 ? 'font-semibold text-danger-fg' : 'text-text-3')}>{r.daysLate}</span>,
      },
      {
        key: 'lateVsOriginal',
        label: 'vs original',
        title: 'Days late measured against the original due date',
        align: 'right',
        sortValue: (r) => r.lateVsOriginal,
        defaultDir: 'desc',
        render: (r) => <span className={cn('tnum', r.lateVsOriginal > r.daysLate ? 'text-warning-fg' : 'text-text-2')}>{r.lateVsOriginal}</span>,
      },
    ],
    [userMap, today],
  )
}

export function LatenessLedger({ tasks, projects, users, ctx, today, historyEnabled }: LatenessLedgerProps) {
  const [filters, setFilters] = useState<LedgerFilters>(DEFAULT_LEDGER_FILTERS)
  const { open: openTask } = useTaskModal()
  const userMap = useMemo(() => new Map(users.map((u) => [u.name, u])), [users])
  const columns = useColumns(userMap, today)
  const { sort, onSort, apply } = useReportSort(columns, { key: 'daysLate', dir: 'desc' })

  const all = useMemo(() => buildLatenessLedger(tasks, ctx, projects), [tasks, ctx, projects])
  const rows = useMemo(() => apply(filterLedger(all, filters)), [all, filters, apply])
  const summary = useMemo(() => {
    const late = rows.filter((r) => r.kind === 'late').length
    const overdue = rows.filter((r) => r.kind === 'overdue').length
    const moves = rows.reduce((s, r) => s + r.extensionCount, 0)
    const extended = rows.reduce((s, r) => s + r.extendedDays, 0)
    const lateDays = rows.reduce((s, r) => s + r.daysLate, 0)
    return { late, overdue, moves, extended, lateDays }
  }, [rows])

  const personOptions = useMemo(() => {
    const ids = new Set<string>()
    for (const r of all) for (const u of r.responsible) ids.add(u)
    const list = [...ids].map((id) => ({ value: id, label: userMap.get(id)?.full_name ?? id })).sort((a, b) => a.label.localeCompare(b.label))
    return [{ value: 'all', label: 'Everyone' }, ...list]
  }, [all, userMap])

  const filtered = filters.project !== null || filters.person !== null || filters.kind !== 'all' || filters.from !== null || filters.to !== null
  const filename = exportFilename('lateness-ledger', today)
  const onCsv = () => {
    const { columns: cols, rows: data } = ledgerExport(rows, users)
    downloadCsv(filename, toCsv(data, cols))
  }
  const onXlsx = () => {
    const { columns: cols, rows: data } = ledgerExport(rows, users)
    return downloadXlsx(filename, [toSheet('Lateness ledger', data, cols)])
  }
  const onPrint = () => printElement(PRINT_ID, { title: `Lateness ledger ${today}`, className: 'print-report' })

  return (
    <section id={PRINT_ID} className="flex flex-col gap-4" data-testid="reports-tab-ledger" aria-label="Lateness ledger">
      <h1 className="hidden print-only text-xl font-semibold">Lateness ledger — {formatLongDate(today)}</h1>
      <div className="flex flex-wrap items-center gap-2" data-no-print>
        <span className="inline-flex h-7 items-center rounded-control border border-border bg-bg px-0.5">
          <ProjectPicker value={filters.project} onChange={(v) => setFilters((f) => ({ ...f, project: v }))} projects={projects} allowNone placeholder="All projects" data-testid="reports-ledger-project" />
        </span>
        <Select value={filters.person ?? 'all'} onValueChange={(v) => setFilters((f) => ({ ...f, person: v === 'all' ? null : v }))} options={personOptions} aria-label="Person" className="w-44" data-testid="reports-ledger-person" />
        <Select value={filters.kind} onValueChange={(v) => setFilters((f) => ({ ...f, kind: v as LedgerKindFilter }))} options={LEDGER_KIND_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} aria-label="Kind" className="w-44" data-testid="reports-ledger-kind" />
        <span className="inline-flex h-7 items-center gap-0.5 rounded-control border border-border bg-bg px-1">
          <DatePicker value={filters.from} onChange={(v) => setFilters((f) => ({ ...f, from: v }))} withTime={false} label="From" placeholder="From" clearable data-testid="reports-ledger-from" />
          <span className="text-xs text-text-3">→</span>
          <DatePicker value={filters.to} onChange={(v) => setFilters((f) => ({ ...f, to: v }))} withTime={false} label="To" placeholder="To" clearable data-testid="reports-ledger-to" />
        </span>
        {filtered && (
          <Button size="xs" variant="ghost" onClick={() => setFilters(DEFAULT_LEDGER_FILTERS)} data-testid="reports-ledger-clear">
            Clear filters
          </Button>
        )}
        <ExportButtons className="ml-auto" onPrint={onPrint} onCsv={onCsv} onXlsx={onXlsx} disabled={rows.length === 0} data-testid="reports-ledger-export" />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-2" data-testid="reports-ledger-summary">
        <span>
          <strong className="tnum text-text">{rows.length}</strong> {rows.length === 1 ? 'row' : 'rows'}
        </span>
        <span>
          <strong className="tnum text-danger-fg">{summary.late}</strong> completed late
        </span>
        <span>
          <strong className="tnum text-warning-fg">{summary.overdue}</strong> overdue now
        </span>
        <span>
          <strong className="tnum text-text">{summary.lateDays}</strong> late days
        </span>
        <span>
          <strong className="tnum text-text">{summary.moves}</strong> deadline moves (+{summary.extended}d)
        </span>
      </div>

      {!historyEnabled && (
        <p className="flex items-center gap-2 rounded-control border border-border bg-bg-subtle px-3 py-2 text-xs text-text-2" data-no-print>
          <Info className="size-3.5 shrink-0 text-info" aria-hidden="true" />
          Deadline moves come from the change history, which only Project Managers can read. This view lists late and overdue tasks.
        </p>
      )}

      <div className="rounded-card border border-border bg-bg-elevated shadow-card">
        <ReportTable<LatenessLedgerRow>
          columns={columns}
          rows={rows}
          rowKey={(r) => r.task}
          sort={sort}
          onSort={onSort}
          onRowClick={(r) => openTask(r.task)}
          caption="Lateness ledger"
          empty={
            <span className="inline-flex flex-col items-center gap-1">
              <ListChecks className="size-5 text-text-3" aria-hidden="true" />
              {all.length === 0 ? 'Nothing late, overdue or extended — well done.' : 'No rows match these filters.'}
            </span>
          }
          data-testid="reports-ledger-table"
        />
      </div>
    </section>
  )
}

export default LatenessLedger
