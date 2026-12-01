/**
 * Gantt model — pure helpers for `GanttView` (no React): the visible date
 * range, zoom metrics, bar geometry, row flattening with collapse state,
 * header bands, weekend shading, dependency edges and the critical path.
 * Unit-tested in `__tests__/ganttModel.test.ts`.
 *
 * Geometry is in pixels from the range start; dates are `YYYY-MM-DD`.
 */
import type { Task } from '@/domain/types'
import { addDays, dateOnly, diffDays, eachDay, endOfWeek, formatDate, isWeekend, startOfWeek } from '@/domain/dates'
import { arrangeSubtasks } from '@/domain/views'

export type GanttZoom = 'day' | 'week' | 'month'

export const ZOOMS: ReadonlyArray<{ value: GanttZoom; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
]

/** Pixels per calendar day per zoom level. */
export const PX_PER_DAY: Readonly<Record<GanttZoom, number>> = { day: 40, week: 14, month: 5 }
export const ROW_HEIGHT = 32
export const HEADER_HEIGHT = 48
export const BAR_HEIGHT = 18
/** Calendar days of padding before the first and after the last dated task. */
const PAD_BEFORE = 7
const PAD_AFTER = 14
/** The range always covers at least three weeks either side of today (six weeks). */
const MIN_AROUND_TODAY = 21

export interface GanttRange {
  start: string
  end: string
  /** Inclusive day count. */
  days: number
}

export interface BarDates {
  start: string
  end: string
  hasStart: boolean
  hasDue: boolean
}

/**
 * Calendar span of a task's bar: `exp_start_date` → `exp_end_date`; with only
 * a due date the bar runs from the day before the due date; with only a start
 * date it is a single day. `null` when the task has neither (unscheduled).
 */
export function barDates(task: Pick<Task, 'exp_start_date' | 'exp_end_date'>): BarDates | null {
  const start = dateOnly(task.exp_start_date)
  const due = dateOnly(task.exp_end_date)
  if (!start && !due) return null
  if (start && due) {
    return start <= due ? { start, end: due, hasStart: true, hasDue: true } : { start: due, end: due, hasStart: true, hasDue: true }
  }
  if (due) return { start: addDays(due, -1), end: due, hasStart: false, hasDue: true }
  return { start: start as string, end: start as string, hasStart: true, hasDue: false }
}

/** min(start/due) − 7d → max(start/due) + 14d, at least six weeks around today, snapped to whole weeks. */
export function ganttRange(tasks: ReadonlyArray<Pick<Task, 'exp_start_date' | 'exp_end_date'>>, today: string): GanttRange {
  let min = addDays(today, -MIN_AROUND_TODAY)
  let max = addDays(today, MIN_AROUND_TODAY)
  for (const t of tasks) {
    const b = barDates(t)
    if (!b) continue
    const s = addDays(b.start, -PAD_BEFORE)
    const e = addDays(b.end, PAD_AFTER)
    if (s < min) min = s
    if (e > max) max = e
  }
  const start = startOfWeek(min)
  const end = endOfWeek(max)
  return { start, end, days: diffDays(end, start) + 1 }
}

/** Left edge (px) of a calendar day. */
export function xForDate(date: string, range: GanttRange, pxPerDay: number): number {
  return diffDays(date, range.start) * pxPerDay
}

/** Calendar day under an x offset (px from the range start). */
export function dateForX(x: number, range: GanttRange, pxPerDay: number): string {
  return addDays(range.start, Math.floor(x / pxPerDay))
}

export interface BarGeometry extends BarDates {
  x: number
  width: number
  milestone: boolean
}

export function barGeometry(task: Pick<Task, 'exp_start_date' | 'exp_end_date' | 'is_milestone'>, range: GanttRange, pxPerDay: number): BarGeometry | null {
  const d = barDates(task)
  if (!d) return null
  return { ...d, x: xForDate(d.start, range, pxPerDay), width: (diffDays(d.end, d.start) + 1) * pxPerDay, milestone: task.is_milestone }
}

export interface GanttRow {
  task: Task
  depth: number
  childCount: number
  open: boolean
  bar: BarGeometry | null
}

export interface GanttRows {
  /** Dated tasks in display order (parents followed by their open children). */
  scheduled: GanttRow[]
  /** Tasks with neither start nor due date. */
  unscheduled: Task[]
}

export interface BuildRowsOptions {
  /** `subtasks: 'separate'` — every task is its own root row. */
  separate: boolean
  /** Whether a parent's children are shown. */
  isOpen: (name: string) => boolean
}

/** Flatten the (already filtered and sorted) tasks into Gantt rows. */
export function buildRows(tasks: Task[], opts: BuildRowsOptions, range: GanttRange, pxPerDay: number): GanttRows {
  const scheduled: Task[] = []
  const unscheduled: Task[] = []
  for (const t of tasks) (barDates(t) ? scheduled : unscheduled).push(t)
  const arr = arrangeSubtasks(scheduled, opts.separate ? 'separate' : 'collapsed')
  const rows: GanttRow[] = []
  const visit = (task: Task, depth: number) => {
    const kids = arr.children[task.name] ?? []
    const open = kids.length > 0 && opts.isOpen(task.name)
    rows.push({ task, depth, childCount: kids.length, open, bar: barGeometry(task, range, pxPerDay) })
    if (open) for (const k of kids) visit(k, depth + 1)
  }
  for (const t of arr.items) visit(t, 0)
  return { scheduled: rows, unscheduled }
}

export interface HeaderBand {
  key: string
  label: string
  x: number
  width: number
}

function bands(days: string[], pxPerDay: number, keyOf: (d: string) => string, labelOf: (d: string) => string): HeaderBand[] {
  const out: HeaderBand[] = []
  for (const d of days) {
    const key = keyOf(d)
    const last = out[out.length - 1]
    if (last && last.key === key) {
      last.width += pxPerDay
    } else {
      out.push({ key, label: labelOf(d), x: last ? last.x + last.width : 0, width: pxPerDay })
    }
  }
  return out
}

/** Two header rows: months over days (day zoom), months over weeks (week zoom), years over months (month zoom). */
export function headerBands(range: GanttRange, zoom: GanttZoom, pxPerDay: number): { top: HeaderBand[]; bottom: HeaderBand[] } {
  const days = eachDay(range.start, range.end)
  switch (zoom) {
    case 'day':
      return {
        top: bands(days, pxPerDay, (d) => d.slice(0, 7), (d) => formatDate(d, 'MMMM yyyy')),
        bottom: bands(days, pxPerDay, (d) => d, (d) => formatDate(d, 'EEEEE d')),
      }
    case 'week':
      return {
        top: bands(days, pxPerDay, (d) => d.slice(0, 7), (d) => formatDate(d, 'MMM yyyy')),
        bottom: bands(days, pxPerDay, (d) => startOfWeek(d), (d) => formatDate(startOfWeek(d), 'd MMM')),
      }
    case 'month':
    default:
      return {
        top: bands(days, pxPerDay, (d) => d.slice(0, 4), (d) => d.slice(0, 4)),
        bottom: bands(days, pxPerDay, (d) => d.slice(0, 7), (d) => formatDate(d, 'MMM')),
      }
  }
}

/** Contiguous weekend blocks (px) for shading. */
export function weekendRects(range: GanttRange, pxPerDay: number): Array<{ x: number; width: number }> {
  const out: Array<{ x: number; width: number }> = []
  let x = 0
  for (const d of eachDay(range.start, range.end)) {
    if (isWeekend(d)) {
      const last = out[out.length - 1]
      if (last && last.x + last.width === x) last.width += pxPerDay
      else out.push({ x, width: pxPerDay })
    }
    x += pxPerDay
  }
  return out
}

export type DragMode = 'move' | 'start' | 'end'

export interface DragPreview {
  name: string
  mode: DragMode
  /** Calendar days moved so far. */
  delta: number
}

/** Bar geometry with the in-progress drag applied (bars never shrink below one day). */
export function previewGeometry(bar: BarGeometry, name: string, drag: DragPreview | null, pxPerDay: number): BarGeometry {
  if (!drag || drag.name !== name || drag.delta === 0) return bar
  const d = drag.delta * pxPerDay
  switch (drag.mode) {
    case 'move':
      return { ...bar, x: bar.x + d }
    case 'start': {
      const width = Math.max(pxPerDay, bar.width - d)
      return { ...bar, x: bar.x + bar.width - width, width }
    }
    case 'end':
    default:
      return { ...bar, width: Math.max(pxPerDay, bar.width + d) }
  }
}

/** Orthogonal SVG path from the end of one bar (x1, y1) to the start of another (x2, y2). */
export function edgePath(x1: number, y1: number, x2: number, y2: number): string {
  const gap = 8
  if (x2 >= x1 + gap * 2) return `M${x1},${y1} H${x1 + gap} V${y2} H${x2}`
  const yMid = y1 + (y2 >= y1 ? ROW_HEIGHT / 2 : -ROW_HEIGHT / 2)
  return `M${x1},${y1} H${x1 + gap} V${yMid} H${x2 - gap} V${y2} H${x2}`
}

export interface DependencyEdge {
  /** The prerequisite task. */
  from: string
  /** The task that depends on `from`. */
  to: string
}

/**
 * `to` depends on `from`. Unknown targets, self-links and parent←child links
 * (ERPNext appends every subtask to its parent's `depends_on`) are skipped.
 */
export function dependencyEdges(tasks: Task[]): DependencyEdge[] {
  const byName = new Map(tasks.map((t) => [t.name, t]))
  const out: DependencyEdge[] = []
  for (const t of tasks) {
    for (const dep of t.dependsOn) {
      const d = byName.get(dep)
      if (!d || d === t || d.parent_task === t.name) continue
      out.push({ from: dep, to: t.name })
    }
  }
  return out
}

/** Bar length in calendar days (0 for unscheduled tasks). */
export function taskDuration(task: Pick<Task, 'exp_start_date' | 'exp_end_date'>): number {
  const b = barDates(task)
  return b ? diffDays(b.end, b.start) + 1 : 0
}

export interface CriticalPath {
  /** Task names from the first prerequisite to the last dependent (empty without any dependency chain). */
  names: string[]
  /** Total duration of the chain in calendar days. */
  days: number
}

/**
 * Longest chain (by summed bar duration) through the dependency edges. Cycles
 * are tolerated (a back-edge contributes 0). A single task without
 * dependencies is not a chain, so the result is empty when there are no edges.
 */
export function criticalPath(tasks: Task[]): CriticalPath {
  const byName = new Map(tasks.map((t) => [t.name, t]))
  const deps = new Map<string, string[]>()
  for (const e of dependencyEdges(tasks)) {
    const list = deps.get(e.to)
    if (list) list.push(e.from)
    else deps.set(e.to, [e.from])
  }
  const memo = new Map<string, number>()
  const via = new Map<string, string | null>()
  const onStack = new Set<string>()
  const longest = (name: string): number => {
    const cached = memo.get(name)
    if (cached !== undefined) return cached
    if (onStack.has(name)) return 0
    onStack.add(name)
    let max = 0
    let best: string | null = null
    for (const d of deps.get(name) ?? []) {
      const v = longest(d)
      if (v > max) {
        max = v
        best = d
      }
    }
    onStack.delete(name)
    const total = taskDuration(byName.get(name) as Task) + max
    memo.set(name, total)
    via.set(name, best)
    return total
  }
  let top: string | null = null
  let topDays = 0
  for (const t of tasks) {
    const v = longest(t.name)
    if (via.get(t.name) && v > topDays) {
      topDays = v
      top = t.name
    }
  }
  const names: string[] = []
  let cur = top
  while (cur) {
    names.push(cur)
    cur = via.get(cur) ?? null
  }
  return names.length >= 2 ? { names: names.reverse(), days: topDays } : { names: [], days: 0 }
}
