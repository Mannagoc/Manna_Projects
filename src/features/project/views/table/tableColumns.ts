/**
 * Pure helpers for the Table view: the per-scope column layout (widths and
 * order, persisted in localStorage), which columns are visible, header
 * sorting, and the text each cell exports to CSV. No React, unit-tested.
 */
import type { CSSProperties } from 'react'
import type { AppUser, Project, SortBy, Task } from '@/domain/types'
import { COLUMN_BY_KEY, statusLabel } from '@/domain/constants'
import { dateOnly, formatDateSmart } from '@/domain/dates'
import { formatHours } from '@/domain/format'
import type { CsvColumn } from '@/lib/csv'

export const SUBJECT_KEY = 'subject'
export const MAX_COLUMN_WIDTH = 900
export const TABLE_ROW_HEIGHT = 36
export const CHECKBOX_CELL_WIDTH = 36
export const LEAD_CELL_WIDTH = 8
export const SUBTASK_INDENT = 20

export interface TableLayout {
  /** Column key → width in px (only columns the user resized). */
  widths: Record<string, number>
  /** Visible column keys in display order (columns not listed keep their canonical place at the end). */
  order: string[]
}

export const EMPTY_LAYOUT: TableLayout = { widths: {}, order: [] }

/** Stable localStorage key for a scope's column layout. */
export function tableLayoutKey(scope: string): string {
  return `manna-projects.table.layout.${scope}`
}

/** Column key → the sort it maps to (clicking a header sorts by it). Others are view-only. */
export const SORT_FOR_COLUMN: Partial<Record<string, SortBy>> = {
  subject: 'subject',
  status: 'status',
  assignees: 'assignee',
  exp_end_date: 'due',
  exp_start_date: 'start',
  priority: 'priority',
  expected_time: 'estimate',
  progress: 'progress',
  creation: 'created',
  modified: 'modified',
}

/**
 * The trailing columns to render: the view state's `columns` (valid keys,
 * never the Name column, no Project column inside a project) in the
 * persisted `order`; columns the order does not know keep the view state's
 * own order after the known ones.
 */
export function visibleTableColumns(stateColumns: readonly string[], order: readonly string[], hasProject: boolean): string[] {
  const visible = [...new Set(stateColumns.filter((k) => COLUMN_BY_KEY[k] && k !== SUBJECT_KEY && (k !== 'project' || !hasProject)))]
  const rank = (k: string) => {
    const i = order.indexOf(k)
    return i >= 0 ? i : order.length + visible.indexOf(k)
  }
  return [...visible].sort((a, b) => rank(a) - rank(b))
}

/** Effective width of a column: the stored width clamped to the column's minimum, else its default. */
export function columnWidth(key: string, widths: Readonly<Record<string, number>>): number {
  const def = COLUMN_BY_KEY[key]
  const fallback = def?.width ?? 120
  const min = def?.minWidth ?? 80
  const stored = widths[key]
  if (stored === undefined || !Number.isFinite(stored)) return fallback
  return Math.min(MAX_COLUMN_WIDTH, Math.max(min, Math.round(stored)))
}

/** Inline style for a fixed-width cell (header and body share it so columns line up). */
export function cellStyle(key: string, widths: Readonly<Record<string, number>>): CSSProperties {
  const width = columnWidth(key, widths)
  return { width, flex: `0 0 ${width}px` }
}

/** Width of a row: leading cell + Name + every trailing column. */
export function rowWidth(columns: readonly string[], widths: Readonly<Record<string, number>>, leading: number): number {
  return leading + columnWidth(SUBJECT_KEY, widths) + columns.reduce((sum, k) => sum + columnWidth(k, widths), 0)
}

/** New display order after moving `key` one step left (-1) or right (+1) among the visible columns. */
export function moveColumn(visible: readonly string[], key: string, dir: -1 | 1): string[] {
  const i = visible.indexOf(key)
  const j = i + dir
  if (i < 0 || j < 0 || j >= visible.length) return [...visible]
  const next = [...visible]
  const a = next[i]
  const b = next[j]
  if (a === undefined || b === undefined) return next
  next[i] = b
  next[j] = a
  return next
}

export interface CellTextContext {
  today: string
  users: ReadonlyMap<string, AppUser>
  projects: ReadonlyMap<string, Project>
  /** Hours tracked per task (falls back to `actual_time`). */
  tracked?: ReadonlyMap<string, number>
  /** For the Parent task column (subject instead of the id). */
  tasks?: ReadonlyMap<string, Task>
}

/** Plain-text value of a cell (CSV export, tooltips). */
export function cellText(task: Task, key: string, ctx: CellTextContext): string {
  switch (key) {
    case SUBJECT_KEY:
      return task.subject
    case 'status':
      return statusLabel(task.status)
    case 'assignees':
      return task.assignees.map((id) => ctx.users.get(id)?.full_name ?? id).join('; ')
    case 'exp_end_date':
    case 'exp_start_date':
      return dateOnly(task[key]) ?? ''
    case 'priority':
      return task.priority ?? ''
    case 'tags':
      return task.tags.join('; ')
    case 'expected_time':
      return task.expected_time > 0 ? formatHours(task.expected_time) : ''
    case 'tracked': {
      const h = ctx.tracked?.get(task.name) ?? task.actual_time
      return h > 0 ? formatHours(h) : ''
    }
    case 'progress':
      return `${Math.round(task.progress ?? 0)}%`
    case 'project':
      return task.project ? (ctx.projects.get(task.project)?.project_name ?? task.project) : ''
    case 'completed_on':
      return task.completed_on ? formatDateSmart(task.completed_on, ctx.today, false) : ''
    case 'creation':
    case 'modified':
      return dateOnly(task[key]) ?? ''
    case 'type':
      return task.type ?? ''
    case 'is_milestone':
      return task.is_milestone ? 'Yes' : ''
    case 'parent_task':
      return task.parent_task ? (ctx.tasks?.get(task.parent_task)?.subject ?? task.parent_task) : ''
    case 'name':
      return task.name
    default:
      return ''
  }
}

/** CSV columns for the export: Name first, then the visible columns in order, then the ID. */
export function csvColumnsFor(columns: readonly string[], ctx: CellTextContext): CsvColumn<Task>[] {
  const keys = [SUBJECT_KEY, ...columns.filter((k) => k !== SUBJECT_KEY && k !== 'name'), 'name']
  return keys.map((key) => ({ header: COLUMN_BY_KEY[key]?.label ?? key, value: (task: Task) => cellText(task, key, ctx) }))
}
