/**
 * Pure helpers for the Board (Kanban) view: what dropping a card into a
 * column changes, what a column's "+ New task" presets, and the subtask
 * progress shown on a card. No React, unit-tested.
 */
import type { GroupBy, NewTask, Task, TaskPriority, TaskStatus } from '@/domain/types'
import { isClosedStatus } from '@/domain/constants'
import { addDays, endOfWeek, toDatetime } from '@/domain/dates'
import type { TaskGroup } from '@/domain/views'

/** The field change a drop into a column applies. `null` = the column is view-only. */
export type DropAction =
  | { kind: 'status'; status: TaskStatus }
  | { kind: 'priority'; priority: TaskPriority | null }
  | { kind: 'assignee'; assignees: string[] }

/** Groupings whose columns accept drops (status, priority and single-assignee replace). */
export function isDroppableGroupBy(groupBy: GroupBy): boolean {
  return groupBy === 'status' || groupBy === 'priority' || groupBy === 'assignee'
}

/**
 * What dropping `task` into `group` should change. `null` when nothing
 * changes (same column, view-only grouping, or the Overdue → To Do merge).
 */
export function dropAction(task: Task, group: Pick<TaskGroup, 'by' | 'value' | 'all'>): DropAction | null {
  if (group.all.some((t) => t.name === task.name)) return null
  switch (group.by) {
    case 'status': {
      const status = group.value as TaskStatus | null
      if (!status || status === task.status) return null
      return { kind: 'status', status }
    }
    case 'priority': {
      const priority = (group.value as TaskPriority | null) ?? null
      if (priority === task.priority) return null
      return { kind: 'priority', priority }
    }
    case 'assignee': {
      const assignees = group.value ? [group.value] : []
      if (assignees.length === task.assignees.length && assignees.every((a) => task.assignees.includes(a))) return null
      return { kind: 'assignee', assignees }
    }
    default:
      return null
  }
}

/**
 * Field presets for a task created from a column's "+ New task" row.
 * `null` = the column gets no quick add (closed statuses).
 */
export function quickAddPresets(group: Pick<TaskGroup, 'by' | 'value'>, today: string): Partial<NewTask> | null {
  const v = group.value
  switch (group.by) {
    case 'status':
      if (v && isClosedStatus(v as TaskStatus)) return null
      return { status: (v as TaskStatus | null) ?? 'Open' }
    case 'priority':
      return v ? { priority: v as TaskPriority } : {}
    case 'assignee':
      return v ? { assignees: [v] } : {}
    case 'dueDate': {
      const byBucket: Record<string, string> = {
        today,
        tomorrow: addDays(today, 1),
        this_week: endOfWeek(today),
        next_week: endOfWeek(addDays(endOfWeek(today), 1)),
      }
      const d = v ? byBucket[v] : undefined
      return d ? { exp_end_date: toDatetime(d) } : {}
    }
    case 'project':
      return v ? { project: v } : {}
    case 'tags':
      return v ? { tags: [v] } : {}
    default:
      return {}
  }
}

export interface SubtaskProgress {
  total: number
  done: number
  /** 0..100 */
  percent: number
}

/** Count of direct children and how many are closed (Completed/Cancelled). */
export function subtaskProgress(children: readonly Task[] | undefined): SubtaskProgress | null {
  if (!children || children.length === 0) return null
  const done = children.filter((c) => isClosedStatus(c.status)).length
  return { total: children.length, done, percent: Math.round((done / children.length) * 100) }
}

/** Stable localStorage key for the collapsed columns of a scope. */
export function collapsedColumnsKey(scope: string): string {
  return `manna-projects.board.collapsed.${scope}`
}
