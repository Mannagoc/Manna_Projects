/**
 * WorkloadView — hours of estimates per person per day over a two-week
 * window (`domain/workload`): rows = project members ∪ assignees of the
 * visible open tasks (+ Unassigned), columns = days (weekends shaded, today
 * highlighted), cells coloured free / under / at / over capacity with a
 * popover listing the contributing tasks (opens the task), a totals column
 * per person and a per-day totals row. Daily capacity is editable and
 * persisted per scope in localStorage. Sticky first column and header.
 * The scope's view state (filters, search, Me mode) narrows the tasks.
 * Works in a project and in Everything (`project` null).
 *
 * Props: `ViewProps`. Default export is stable for ViewHost.
 */
import { CalendarX, ChevronLeft, ChevronRight, CircleAlert, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Task } from '@/domain/types'
import { DEFAULT_CAPACITY_HOURS } from '@/domain/constants'
import { addDays, formatDate, formatDateSmart, isWeekend, today as todayFn } from '@/domain/dates'
import { formatHours, pluralize } from '@/domain/format'
import { applyViewPipeline, type ViewContext } from '@/domain/views'
import { UNASSIGNED_USER, workloadMatrix, type CapacityStatus, type WorkloadCell, type WorkloadRow } from '@/domain/workload'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { Avatar, Badge, Button, Collapsible, EmptyState, IconButton, Input, Popover, PopoverContent, PopoverTrigger, SkeletonRows } from '@/components/ui'
import { AssigneeStack, StatusPill } from '@/components/pickers'
import { useUserMap, useUsers } from '@/queries/useUsers'
import { useCurrentUserId } from '@/store/session'
import { useViewState } from '@/store/viewState'
import type { ViewProps } from '../viewTypes'
import { MAX_CAPACITY, MIN_CAPACITY, capacityStorageKey, clampCapacity, windowFrom, workloadUsers } from './workload/workloadModel'

const CELL_WIDTH = 64
const NAME_WIDTH = 220

const STATUS_CLASS: Record<CapacityStatus, string> = {
  free: 'text-text-3',
  under: 'bg-success/10 text-success-fg',
  at: 'bg-warning/15 text-warning-fg',
  over: 'bg-danger/12 font-semibold text-danger-fg',
}

const LEGEND: ReadonlyArray<{ status: CapacityStatus; label: string }> = [
  { status: 'under', label: 'Under' },
  { status: 'at', label: 'At capacity' },
  { status: 'over', label: 'Over' },
]

export default function WorkloadView({ scope, tasks, project, projects, isLoading, error, onOpenTask, refetch }: ViewProps) {
  const today = todayFn()
  const { state, patch } = useViewState(scope)
  const me = useCurrentUserId()
  const { data: allUsers } = useUsers()
  const users = useUserMap()
  const [anchor, setAnchor] = useState(today)
  const [storedCapacity, setStoredCapacity] = useLocalStorage<number>(capacityStorageKey(scope), DEFAULT_CAPACITY_HOURS)
  const capacity = clampCapacity(storedCapacity)
  const [capacityText, setCapacityText] = useState<string | null>(null)

  const allProjects = useMemo(() => projects ?? (project ? [project] : []), [projects, project])
  const ctx = useMemo<ViewContext>(() => ({ today, me, users: allUsers ?? [], projects: allProjects }), [today, me, allUsers, allProjects])
  const visible = useMemo(() => applyViewPipeline(tasks, state, ctx), [tasks, state, ctx])
  const byName = useMemo(() => new Map(visible.map((t) => [t.name, t])), [visible])
  const nameOf = useMemo(
    () => (id: string) => (id === UNASSIGNED_USER ? 'Unassigned' : (users.get(id)?.full_name ?? project?.users.find((u) => u.user === id)?.full_name ?? id)),
    [users, project],
  )
  const window_ = useMemo(() => windowFrom(anchor), [anchor])
  const rowUsers = useMemo(() => workloadUsers(visible, project?.memberIds ?? [], nameOf), [visible, project, nameOf])
  const matrix = useMemo(() => workloadMatrix(visible, rowUsers, window_.from, window_.to, { capacity }), [visible, rowUsers, window_, capacity])
  const dayTotals = useMemo(
    () => matrix.days.map((_, i) => Math.round(matrix.rows.reduce((s, r) => s + (r.cells[i]?.hours ?? 0), 0) * 100) / 100),
    [matrix],
  )
  const workdays = matrix.days.filter((d) => !isWeekend(d)).length

  const commitCapacity = () => {
    if (capacityText === null) return
    const next = clampCapacity(Number(capacityText))
    setStoredCapacity(next)
    setCapacityText(null)
  }

  // ---- states
  if (isLoading && tasks.length === 0) {
    return (
      <div className="min-h-0 flex-1" data-testid="workload-view-loading">
        <SkeletonRows rows={6} columns={6} rowHeight={40} className="px-2" />
      </div>
    )
  }
  if (error && tasks.length === 0) {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Workload could not load"
        description={errorMessage(error)}
        action={refetch ? <Button onClick={() => refetch()}>Try again</Button> : undefined}
        className="min-h-0 flex-1"
        data-testid="workload-view-error"
      />
    )
  }
  if (tasks.length === 0) {
    return <EmptyState icon={Users} title="No tasks to schedule" description="Workload shows the hours of estimates due each day once tasks have estimates and dates." className="min-h-0 flex-1" data-testid="workload-view-empty" />
  }

  const rangeLabel = `${formatDate(window_.from, 'd MMM')} – ${formatDate(window_.to, 'd MMM yyyy')}`
  const noRows = matrix.rows.length === 0

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="workload-view">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        <div className="inline-flex items-center gap-1">
          <IconButton label="Previous week" icon={<ChevronLeft />} size="sm" onClick={() => setAnchor((a) => addDays(a, -7))} data-testid="workload-prev" />
          <Button size="sm" variant="secondary" onClick={() => setAnchor(today)} data-testid="workload-today">
            Today
          </Button>
          <IconButton label="Next week" icon={<ChevronRight />} size="sm" onClick={() => setAnchor((a) => addDays(a, 7))} data-testid="workload-next" />
        </div>
        <span className="text-sm font-medium tnum text-text" data-testid="workload-range">
          {rangeLabel}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-text-2">
            Capacity
            <Input
              type="number"
              size="xs"
              min={MIN_CAPACITY}
              max={MAX_CAPACITY}
              step={0.5}
              value={capacityText ?? String(capacity)}
              onChange={(e) => setCapacityText(e.target.value)}
              onBlur={commitCapacity}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitCapacity()
                if (e.key === 'Escape') setCapacityText(null)
              }}
              className="w-16 text-right tnum"
              aria-label="Daily capacity in hours"
              data-testid="workload-capacity"
            />
            h/day
          </label>
          <ul className="hidden items-center gap-2 text-xs text-text-3 md:flex" aria-label="Legend">
            {LEGEND.map((l) => (
              <li key={l.status} className="inline-flex items-center gap-1">
                <span className={cn('inline-block size-3 rounded-sm border border-border', STATUS_CLASS[l.status])} aria-hidden="true" />
                {l.label}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {noRows ? (
          <EmptyState
            icon={Users}
            title="No one to show"
            description={state.filters.length > 0 || state.search || state.meMode ? 'Filters, search or Me mode hide every task.' : 'Assign tasks or add members to see their workload.'}
            action={state.filters.length > 0 || state.search || state.meMode ? <Button onClick={() => patch({ filters: [], search: '', meMode: false })}>Clear filters</Button> : undefined}
            size="sm"
            className="py-16"
            data-testid="workload-view-no-rows"
          />
        ) : (
          <table className="min-w-max border-separate border-spacing-0 text-sm" data-testid="workload-table">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 top-0 z-30 h-11 border-b border-r border-border bg-bg px-3 text-left text-xs font-medium text-text-3" style={{ minWidth: NAME_WIDTH }}>
                  Person
                </th>
                {matrix.days.map((d) => {
                  const weekend = isWeekend(d)
                  const isToday = d === today
                  return (
                    <th key={d} scope="col" className={cn('sticky top-0 z-20 h-11 border-b border-border bg-bg px-1 text-center text-xs font-medium', weekend ? 'bg-bg-subtle text-text-3' : 'text-text-2', isToday && 'text-brand')} style={{ width: CELL_WIDTH, minWidth: CELL_WIDTH }} aria-current={isToday ? 'date' : undefined}>
                      <span className="block leading-4">{formatDate(d, 'EEE')}</span>
                      <span className={cn('inline-flex min-w-5 justify-center rounded-full leading-4 tnum', isToday && 'bg-brand font-semibold text-brand-fg')}>{formatDate(d, 'd')}</span>
                    </th>
                  )
                })}
                <th scope="col" className="sticky top-0 z-20 h-11 border-b border-l border-border bg-bg px-2 text-right text-xs font-medium text-text-3" style={{ minWidth: 96 }}>
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((row) => (
                <WorkloadUserRow key={row.user} row={row} name={nameOf(row.user)} image={row.user === UNASSIGNED_USER ? null : (users.get(row.user)?.user_image ?? null)} capacity={capacity} workdays={workdays} today={today} byName={byName} onOpenTask={onOpenTask} nameOf={nameOf} />
              ))}
              <tr data-testid="workload-totals">
                <th scope="row" className="sticky left-0 z-10 border-r border-t border-border bg-bg px-3 py-2 text-left text-xs font-medium text-text-3">
                  Team total
                </th>
                {dayTotals.map((h, i) => {
                  const d = matrix.days[i] ?? ''
                  return (
                    <td key={d} className={cn('border-t border-border px-1 py-2 text-center text-xs font-medium tnum', isWeekend(d) ? 'bg-bg-subtle text-text-3' : 'text-text-2')}>
                      {h > 0 ? formatHours(h) : ''}
                    </td>
                  )
                })}
                <td className="border-l border-t border-border px-2 py-2 text-right text-xs font-semibold tnum text-text">{formatHours(dayTotals.reduce((s, h) => s + h, 0))}</td>
              </tr>
            </tbody>
          </table>
        )}

        {matrix.unscheduled.length > 0 && (
          <Collapsible title="Unscheduled" count={matrix.unscheduled.length} icon={<CalendarX />} defaultOpen={false} className="border-t border-border px-2 py-1" contentClassName="pb-2" data-testid="workload-unscheduled">
            <p className="px-2 pb-1 text-xs text-text-3">Open tasks without a start or due date — they are not counted above.</p>
            <ul className="flex flex-col">
              {matrix.unscheduled.slice(0, 50).map((t) => (
                <li key={t.name}>
                  <button type="button" onClick={() => onOpenTask(t.name)} className="row-hover flex w-full items-center gap-2 rounded-control px-2 py-1 text-left text-sm">
                    <StatusPill value={t.status} size="xs" variant="dot" showLabel={false} />
                    <span className="min-w-0 flex-1 truncate text-text">{t.subject}</span>
                    <AssigneeStack value={t.assignees} users={users} size="xs" />
                    {t.expected_time > 0 && <span className="text-xs tnum text-text-3">{formatHours(t.expected_time)}</span>}
                  </button>
                </li>
              ))}
              {matrix.unscheduled.length > 50 && <li className="px-2 py-1 text-xs text-text-3">+{matrix.unscheduled.length - 50} more</li>}
            </ul>
          </Collapsible>
        )}
      </div>
    </div>
  )
}

interface WorkloadUserRowProps {
  row: WorkloadRow
  name: string
  image: string | null
  capacity: number
  workdays: number
  today: string
  byName: Map<string, Task>
  onOpenTask: (name: string) => void
  nameOf: (id: string) => string
}

function WorkloadUserRow({ row, name, image, capacity, workdays, today, byName, onOpenTask, nameOf }: WorkloadUserRowProps) {
  const available = capacity * workdays
  const over = row.totalHours > available + 1e-9
  const unassigned = row.user === UNASSIGNED_USER
  return (
    <tr data-testid="workload-row" data-user={row.user}>
      <th scope="row" className="sticky left-0 z-10 border-b border-r border-border bg-bg px-3 py-1.5 text-left font-normal">
        <span className="inline-flex max-w-full items-center gap-2">
          {unassigned ? <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-dashed border-border-strong text-text-3 [&_svg]:size-3.5"><Users /></span> : <Avatar name={name} seed={row.user} src={image} size="sm" />}
          <span className="min-w-0">
            <span className={cn('block truncate text-sm', unassigned ? 'text-text-3' : 'text-text')}>{name}</span>
            {row.overDays > 0 && <span className="block text-2xs text-danger-fg">{pluralize(row.overDays, 'day')} over</span>}
          </span>
        </span>
      </th>
      {row.cells.map((cell) => (
        <WorkloadCellView key={cell.date} cell={cell} person={name} today={today} byName={byName} onOpenTask={onOpenTask} nameOf={nameOf} />
      ))}
      <td className="border-b border-l border-border px-2 py-1.5 text-right">
        <Badge variant={over ? 'danger' : row.totalHours > 0 ? 'neutral' : 'outline'} className="tnum" title={`${formatHours(row.totalHours)} scheduled of ${formatHours(available)} available`}>
          {formatHours(row.totalHours)} / {formatHours(available)}
        </Badge>
      </td>
    </tr>
  )
}

interface WorkloadCellProps {
  cell: WorkloadCell
  person: string
  today: string
  byName: Map<string, Task>
  onOpenTask: (name: string) => void
  nameOf: (id: string) => string
}

function WorkloadCellView({ cell, person, today, byName, onOpenTask, nameOf }: WorkloadCellProps) {
  const isToday = cell.date === today
  const base = cn('border-b border-border p-0.5 text-center', cell.weekend && 'bg-bg-subtle', isToday && 'shadow-[inset_2px_0_0_var(--color-brand),inset_-2px_0_0_var(--color-brand)]')
  if (cell.tasks.length === 0) {
    return <td className={base} data-testid="workload-cell" data-status="free" aria-label={`${person}, ${formatDate(cell.date, 'EEE d MMM')}: free`} />
  }
  return (
    <td className={base} data-testid="workload-cell" data-status={cell.status}>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn('flex h-8 w-full items-center justify-center rounded-sm text-xs tnum outline-none transition-[filter] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-brand', STATUS_CLASS[cell.status])}
            aria-label={`${person}, ${formatDate(cell.date, 'EEE d MMM')}: ${formatHours(cell.hours)} of ${formatHours(cell.capacity)} (${cell.status}), ${pluralize(cell.tasks.length, 'task')}`}
          >
            {formatHours(cell.hours)}
          </button>
        </PopoverTrigger>
        <PopoverContent unpadded className="w-80" align="center" data-testid="workload-cell-popover">
          <div className="border-b border-border px-3 py-2 text-xs text-text-2">
            <span className="font-semibold text-text">{person}</span> · {formatDate(cell.date, 'EEE d MMM')} · <span className={cn('font-medium', cell.status === 'over' ? 'text-danger-fg' : 'text-text')}>{formatHours(cell.hours)}</span>
            {cell.capacity > 0 && <> of {formatHours(cell.capacity)}</>}
          </div>
          <ul className="max-h-72 overflow-auto p-1">
            {cell.tasks.map((share) => {
              const task = byName.get(share.name)
              if (!task) return null
              return (
                <li key={share.name}>
                  <button type="button" onClick={() => onOpenTask(task.name)} className="row-hover flex w-full items-start gap-2 rounded-control px-2 py-1.5 text-left" data-testid="workload-popover-task">
                    <StatusPill value={task.status} size="xs" variant="dot" showLabel={false} className="mt-1" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-text">{task.subject}</span>
                      <span className="block text-xs text-text-3">
                        Due {formatDateSmart(task.exp_end_date, today) || 'none'}
                        {task.expected_time > 0 && <> · {formatHours(task.expected_time)} total</>}
                        {task.assignees.length > 1 && <> · also {task.assignees.filter((a) => nameOf(a) !== person).map(nameOf).join(', ')}</>}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-medium tnum text-text-2">{formatHours(share.hours)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </PopoverContent>
      </Popover>
    </td>
  )
}
