/**
 * GanttView — custom SVG/CSS timeline (project and Everything). Left: a
 * sticky table (subject with subtask indent + collapse chevrons, assignees,
 * due). Right: the scrollable timeline with day / week / month zoom, today
 * line, weekend shading (day zoom), month/week header bands, bars from
 * `exp_start_date` (or due − 1 day) to `exp_end_date` coloured by status with
 * a progress fill, milestone diamonds, dependency arrows (`dependsOn`, minus
 * the parent←child links ERPNext adds) and a critical-path toggle (longest
 * chain by duration). Undated tasks sit in an "Unscheduled" section where an
 * editor can set a due date. Editors drag a bar to move it (start and due)
 * or its edges to resize — through `useTaskActions()` (`setStart` /
 * `setDue`, the latter opening `DueReasonDialog`); members get a read-only
 * chart. Rows run through the scope's view state (`applyViewPipeline`).
 *
 * Props: `ViewProps`. Default export is stable for ViewHost.
 */
import { ChartGantt, ChevronRight, CircleAlert, Diamond, EyeOff, Route, SearchX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import type { AppUser, SubtasksMode, Task } from '@/domain/types'
import { addDays, dateOnly, formatDateSmart, timePart, toDatetime, today as todayFn } from '@/domain/dates'
import { isOverdue } from '@/domain/deadlines'
import { pluralize } from '@/domain/format'
import { applyViewPipeline, type ViewContext } from '@/domain/views'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { Badge, Button, EmptyState, SegmentedControl, SkeletonRows } from '@/components/ui'
import { AssigneeStack, DatePicker } from '@/components/pickers'
import { DueReasonDialog } from '@/components/task/DueReasonDialog'
import { useTaskActions } from '@/components/task/useTaskActions'
import { useUserMap, useUsers } from '@/queries/useUsers'
import { useCurrentUserId } from '@/store/session'
import { useViewState } from '@/store/viewState'
import type { ViewProps } from '../viewTypes'
import { GanttBody, GanttHeader } from './gantt/GanttTimeline'
import { HEADER_HEIGHT, PX_PER_DAY, ROW_HEIGHT, ZOOMS, buildRows, criticalPath, dependencyEdges, ganttRange, xForDate, type BarGeometry, type DragMode, type DragPreview, type GanttRow, type GanttZoom } from './gantt/ganttModel'

const LEFT_WIDTH = 440
const INDENT = 18
const NO_NAMES: ReadonlySet<string> = new Set()
const NO_CRITICAL: ReadonlySet<string> = new Set()

interface DragSession extends DragPreview {
  originX: number
  moved: boolean
  bar: BarGeometry
}

interface PendingStart {
  task: Task
  start: string
}

export default function GanttView({ scope, tasks, project, projects, isLoading, error, onOpenTask, refetch }: ViewProps) {
  const today = todayFn()
  const { state, patch } = useViewState(scope)
  const me = useCurrentUserId()
  const { data: allUsers } = useUsers()
  const users = useUserMap()
  const actions = useTaskActions()
  const { canEdit } = actions
  const [zoom, setZoom] = useLocalStorage<GanttZoom>(`manna-projects.gantt.zoom.${scope}`, 'week')
  const [showCritical, setShowCritical] = useState(false)
  const [hovered, setHovered] = useState<string | null>(null)
  const [drag, setDrag] = useState<DragPreview | null>(null)
  const dragRef = useRef<DragSession | null>(null)
  const pendingStartRef = useRef<PendingStart | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  // Parents whose subtasks are flipped from the mode default; forgotten when the mode changes.
  const [toggledState, setToggledState] = useState<{ mode: SubtasksMode; names: Set<string> }>(() => ({ mode: state.subtasks, names: new Set() }))
  const toggled = toggledState.mode === state.subtasks ? toggledState.names : NO_NAMES
  const mode = state.subtasks
  const isOpen = useCallback((name: string) => (mode === 'collapsed' ? toggled.has(name) : !toggled.has(name)), [mode, toggled])
  const toggleParent = useCallback(
    (name: string) =>
      setToggledState((prev) => {
        const next = new Set(prev.mode === mode ? prev.names : NO_NAMES)
        if (next.has(name)) next.delete(name)
        else next.add(name)
        return { mode, names: next }
      }),
    [mode],
  )

  // ---- the view pipeline → rows
  const allProjects = useMemo(() => projects ?? (project ? [project] : []), [projects, project])
  const ctx = useMemo<ViewContext>(() => ({ today, me, users: allUsers ?? [], projects: allProjects }), [today, me, allUsers, allProjects])
  const visible = useMemo(() => applyViewPipeline(tasks, state, ctx), [tasks, state, ctx])
  const byName = useMemo(() => new Map(visible.map((t) => [t.name, t])), [visible])
  const range = useMemo(() => ganttRange(visible, today), [visible, today])
  const pxPerDay = PX_PER_DAY[zoom] ?? PX_PER_DAY.week
  const timelineWidth = range.days * pxPerDay
  const rows = useMemo(() => buildRows(visible, { separate: mode === 'separate', isOpen }, range, pxPerDay), [visible, mode, isOpen, range, pxPerDay])
  const rowTasks = useMemo(() => rows.scheduled.map((r) => r.task), [rows])
  const edges = useMemo(() => dependencyEdges(rowTasks), [rowTasks])
  const critical = useMemo(() => (showCritical ? criticalPath(visible) : null), [showCritical, visible])
  const criticalSet = useMemo<ReadonlySet<string>>(() => (critical ? new Set(critical.names) : NO_CRITICAL), [critical])

  // ---- keep today in view when the zoom or the range changes
  const todayX = xForDate(today, range, pxPerDay)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollLeft = Math.max(0, todayX - Math.max(120, (el.clientWidth - LEFT_WIDTH) / 3))
  }, [todayX, zoom, range.start])

  const scrollToToday = () => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ left: Math.max(0, todayX - Math.max(120, (el.clientWidth - LEFT_WIDTH) / 3)), behavior: 'smooth' })
  }

  // ---- drag (editors only)
  const applyDrag = useCallback(
    (task: Task, bar: BarGeometry, dragMode: DragMode, delta: number) => {
      const withTime = (date: string, from: string | null) => toDatetime(date, timePart(from))
      if (dragMode === 'start') {
        const next = addDays(bar.start, delta)
        actions.setStart(task, withTime(next > bar.end ? bar.end : next, task.exp_start_date))
        return
      }
      if (dragMode === 'end') {
        const floor = bar.hasStart ? bar.start : addDays(bar.start, 1)
        const next = addDays(bar.end, delta)
        actions.setDue(task, withTime(next < floor ? floor : next, task.exp_end_date))
        return
      }
      // move: shift start and due together, ordered so the server never sees start > due
      const start = withTime(addDays(bar.start, delta), task.exp_start_date)
      const due = withTime(addDays(bar.end, delta), task.exp_end_date)
      if (bar.hasStart && bar.hasDue) {
        if (delta > 0) {
          if (task.exp_end_date) {
            // the due change waits for the reason dialog; the start follows once it is confirmed
            pendingStartRef.current = { task, start }
            actions.setDue(task, due)
          } else {
            actions.setDue(task, due)
            actions.setStart(task, start)
          }
        } else {
          actions.setStart(task, start)
          actions.setDue(task, due)
        }
      } else if (bar.hasDue) {
        actions.setDue(task, due)
      } else {
        actions.setStart(task, start)
      }
    },
    [actions],
  )

  const onBarPointerDown = useCallback(
    (e: ReactPointerEvent<SVGElement>, row: GanttRow, dragMode: DragMode) => {
      if (!canEdit || e.button !== 0 || !row.bar) return
      e.preventDefault()
      e.stopPropagation()
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* capture is best effort */
      }
      const m: DragMode = row.bar.milestone ? 'move' : dragMode
      dragRef.current = { name: row.task.name, mode: m, delta: 0, originX: e.clientX, moved: false, bar: row.bar }
      setDrag({ name: row.task.name, mode: m, delta: 0 })
    },
    [canEdit],
  )
  const onPointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const s = dragRef.current
      if (!s) return
      const dx = e.clientX - s.originX
      if (Math.abs(dx) > 3) s.moved = true
      const delta = Math.round(dx / pxPerDay)
      if (delta !== s.delta) {
        s.delta = delta
        setDrag({ name: s.name, mode: s.mode, delta })
      }
    },
    [pxPerDay],
  )
  const onPointerUp = useCallback(() => {
    const s = dragRef.current
    if (!s) return
    dragRef.current = null
    setDrag(null)
    if (!s.moved) {
      onOpenTask(s.name)
      return
    }
    if (s.delta === 0) return
    const task = byName.get(s.name)
    if (task) applyDrag(task, s.bar, s.mode, s.delta)
  }, [applyDrag, byName, onOpenTask])
  const onPointerCancel = useCallback(() => {
    dragRef.current = null
    setDrag(null)
  }, [])

  const confirmDue = (reason: string) => {
    actions.confirmDue(reason)
    const p = pendingStartRef.current
    pendingStartRef.current = null
    if (p) actions.setStart(p.task, p.start)
  }
  const cancelDue = () => {
    pendingStartRef.current = null
    actions.cancelDue()
  }

  // ---- states
  if (isLoading && tasks.length === 0) {
    return (
      <div className="min-h-0 flex-1" data-testid="gantt-view-loading">
        <SkeletonRows rows={10} columns={3} rowHeight={ROW_HEIGHT} className="px-2" />
      </div>
    )
  }
  if (error && tasks.length === 0) {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Gantt could not load"
        description={errorMessage(error)}
        action={refetch ? <Button onClick={() => refetch()}>Try again</Button> : undefined}
        className="min-h-0 flex-1"
        data-testid="gantt-view-error"
      />
    )
  }
  if (tasks.length === 0) {
    return <EmptyState icon={ChartGantt} title="No tasks to plan" description="The timeline fills in once tasks have start and due dates." className="min-h-0 flex-1" data-testid="gantt-view-empty" />
  }
  if (visible.length === 0) {
    const closedHidden = !state.showClosed && tasks.some((t) => t.status === 'Completed' || t.status === 'Cancelled')
    return (
      <EmptyState
        icon={SearchX}
        title="No tasks match this view"
        description={closedHidden ? 'Filters, search or Me mode hide every task, and closed tasks are hidden.' : 'Filters, search or Me mode hide every task.'}
        action={
          <div className="flex items-center gap-2">
            <Button onClick={() => patch({ filters: [], search: '', meMode: false })}>Clear filters</Button>
            {closedHidden && (
              <Button variant="ghost" leftIcon={<EyeOff />} onClick={() => patch({ showClosed: true })}>
                Show closed
              </Button>
            )}
          </div>
        }
        className="min-h-0 flex-1"
        data-testid="gantt-view-no-match"
      />
    )
  }

  const totalWidth = LEFT_WIDTH + timelineWidth

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="gantt-view">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        <SegmentedControl options={ZOOMS.map((z) => ({ value: z.value, label: z.label }))} value={zoom} onValueChange={setZoom} aria-label="Zoom" data-testid="gantt-zoom" />
        <Button size="sm" variant="secondary" onClick={scrollToToday} data-testid="gantt-today-button">
          Today
        </Button>
        <Button size="sm" variant={showCritical ? 'primary' : 'secondary'} active={showCritical} leftIcon={<Route />} onClick={() => setShowCritical((v) => !v)} data-testid="gantt-critical">
          Critical path
        </Button>
        {critical && (
          <Badge variant={critical.names.length > 0 ? 'danger' : 'neutral'} data-testid="gantt-critical-summary">
            {critical.names.length > 0 ? `${pluralize(critical.names.length, 'task')} · ${pluralize(critical.days, 'day')}` : 'No dependency chain'}
          </Badge>
        )}
        <span className="ml-auto text-xs text-text-3">
          {rows.scheduled.length} scheduled · {rows.unscheduled.length} unscheduled
          {canEdit && <span className="hidden lg:inline"> · drag a bar to move it, its edges to resize</span>}
        </span>
      </div>

      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto" data-testid="gantt-scroll">
        <div style={{ width: totalWidth, minWidth: '100%' }}>
          {/* header */}
          <div className="sticky top-0 z-20 flex bg-bg" style={{ height: HEADER_HEIGHT }}>
            <div className="sticky left-0 z-30 flex shrink-0 items-end gap-2 border-b border-r border-border bg-bg px-2 pb-1.5 text-xs font-medium text-text-3" style={{ width: LEFT_WIDTH }}>
              <span className="flex-1 pl-6">Name</span>
              <span className="w-16 shrink-0">Assignee</span>
              <span className="w-20 shrink-0">Due</span>
            </div>
            <div className="border-b border-border">
              <GanttHeader range={range} zoom={zoom} pxPerDay={pxPerDay} width={timelineWidth} today={today} />
            </div>
          </div>

          {/* body */}
          {rows.scheduled.length > 0 ? (
            <div className="flex">
              <div className="sticky left-0 z-10 shrink-0 border-r border-border bg-bg shadow-[2px_0_4px_-2px_rgb(0_0_0/0.08)]" style={{ width: LEFT_WIDTH }} role="list" aria-label="Scheduled tasks">
                {rows.scheduled.map((r) => (
                  <LeftRow key={r.task.name} row={r} today={today} users={users} hovered={hovered === r.task.name} critical={criticalSet.has(r.task.name)} dim={showCritical && criticalSet.size > 0 && !criticalSet.has(r.task.name)} onHover={setHovered} onOpen={onOpenTask} onToggle={toggleParent} />
                ))}
              </div>
              <div className="relative shrink-0" style={{ width: timelineWidth }}>
                <GanttBody
                  rows={rows.scheduled}
                  range={range}
                  zoom={zoom}
                  pxPerDay={pxPerDay}
                  width={timelineWidth}
                  today={today}
                  edges={edges}
                  critical={criticalSet}
                  showCritical={showCritical}
                  drag={drag}
                  canEdit={canEdit}
                  hovered={hovered}
                  onHover={setHovered}
                  onOpen={onOpenTask}
                  onBarPointerDown={onBarPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerCancel}
                />
              </div>
            </div>
          ) : (
            <div className="sticky left-0 px-4 py-8 text-sm text-text-3" style={{ width: LEFT_WIDTH + 320 }}>
              No task has a start or due date yet{canEdit ? ' — set one below to place it on the timeline.' : '.'}
            </div>
          )}

          {/* unscheduled */}
          {rows.unscheduled.length > 0 && (
            <section aria-label="Unscheduled tasks" data-testid="gantt-unscheduled">
              <div className="sticky left-0 flex items-center gap-2 border-y border-border bg-bg-subtle px-3 text-xs font-semibold uppercase tracking-wide text-text-3" style={{ height: ROW_HEIGHT, width: LEFT_WIDTH + 320 }}>
                Unscheduled <span className="font-medium normal-case tracking-normal">· {rows.unscheduled.length}</span>
                <span className="ml-2 font-normal normal-case tracking-normal">{canEdit ? 'Set a due date to place a task on the timeline' : 'No start or due date'}</span>
              </div>
              {rows.unscheduled.map((t) => (
                <div key={t.name} className="row-hover sticky left-0 flex items-center gap-2 border-b border-border bg-bg px-2" style={{ height: ROW_HEIGHT, width: LEFT_WIDTH + 320 }} data-testid="gantt-unscheduled-row" data-task={t.name}>
                  <button type="button" onClick={() => onOpenTask(t.name)} className="flex min-w-0 flex-1 items-center gap-2 pl-6 text-left text-sm text-text hover:underline" style={{ width: LEFT_WIDTH - 180 }}>
                    {t.is_milestone && <Diamond className="size-3.5 shrink-0 text-text-3" aria-hidden="true" />}
                    <span className="truncate">{t.subject}</span>
                  </button>
                  <span className="w-16 shrink-0">
                    <AssigneeStack value={t.assignees} users={users} size="xs" max={2} />
                  </span>
                  <span className="shrink-0">
                    <DatePicker value={t.exp_end_date} onChange={canEdit ? (d) => actions.setDue(t, d) : undefined} readOnly={!canEdit} size="xs" placeholder={canEdit ? 'Set due date' : 'No date'} data-testid="gantt-unscheduled-due" />
                  </span>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>

      <DueReasonDialog open={actions.pendingDue !== null} from={actions.pendingDue?.task.exp_end_date ?? null} to={actions.pendingDue?.due ?? null} subject={actions.pendingDue?.task.subject} onConfirm={confirmDue} onCancel={cancelDue} />
    </div>
  )
}

interface LeftRowProps {
  row: GanttRow
  today: string
  users: Map<string, AppUser>
  hovered: boolean
  critical: boolean
  dim: boolean
  onHover: (name: string | null) => void
  onOpen: (name: string) => void
  onToggle: (name: string) => void
}

function LeftRow({ row, today, users, hovered, critical, dim, onHover, onOpen, onToggle }: LeftRowProps) {
  const { task } = row
  const overdue = isOverdue(task, today)
  const due = dateOnly(task.exp_end_date)
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter') {
      e.preventDefault()
      onOpen(task.name)
    } else if (e.key === 'ArrowRight' && row.childCount > 0 && !row.open) {
      e.preventDefault()
      onToggle(task.name)
    } else if (e.key === 'ArrowLeft' && row.childCount > 0 && row.open) {
      e.preventDefault()
      onToggle(task.name)
    }
  }
  return (
    <div
      role="listitem"
      tabIndex={0}
      onClick={() => onOpen(task.name)}
      onKeyDown={onKeyDown}
      onMouseEnter={() => onHover(task.name)}
      className={cn('flex cursor-pointer items-center gap-2 border-b border-border px-2 text-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand', hovered && 'bg-bg-hover', dim && 'opacity-50')}
      style={{ height: ROW_HEIGHT }}
      data-testid="gantt-row"
      data-task={task.name}
    >
      <span className="flex min-w-0 flex-1 items-center gap-1" style={{ paddingLeft: row.depth * INDENT }}>
        {row.childCount > 0 ? (
          <button
            type="button"
            aria-expanded={row.open}
            aria-label={`${row.open ? 'Collapse' : 'Expand'} ${pluralize(row.childCount, 'subtask')}`}
            onClick={(e) => {
              e.stopPropagation()
              onToggle(task.name)
            }}
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-text-3 hover:bg-bg-active hover:text-text"
            data-testid="gantt-toggle"
          >
            <ChevronRight className={cn('size-3.5 transition-transform duration-150', row.open && 'rotate-90')} />
          </button>
        ) : (
          <span className="inline-block size-5 shrink-0" aria-hidden="true" />
        )}
        {task.is_milestone && <Diamond className="size-3.5 shrink-0 text-text-3" aria-hidden="true" />}
        <span className={cn('truncate', critical ? 'font-medium text-danger-fg' : 'text-text', (task.status === 'Completed' || task.status === 'Cancelled') && 'text-text-3 line-through')}>{task.subject}</span>
        {row.childCount > 0 && <span className="shrink-0 text-xs tnum text-text-3">{row.childCount}</span>}
      </span>
      <span className="w-16 shrink-0">
        <AssigneeStack value={task.assignees} users={users} size="xs" max={2} />
      </span>
      <span className={cn('w-20 shrink-0 truncate text-xs tnum', overdue ? 'font-medium text-danger-fg' : due === today ? 'font-medium text-warning-fg' : 'text-text-2')}>{formatDateSmart(task.exp_end_date, today, false) || '—'}</span>
    </div>
  )
}
