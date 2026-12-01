import { describe, expect, it } from 'vitest'
import type { TaskGroup } from '@/domain/views'
import { UNASSIGNED } from '@/domain/views'
import { TODAY, USERS, makeTask } from '@/test/fixtures'
import { dropAction, isDroppableGroupBy, quickAddPresets, subtaskProgress } from '../boardHelpers'

function group(by: TaskGroup['by'], value: string | null, all: TaskGroup['all'] = []): Pick<TaskGroup, 'by' | 'value' | 'all'> {
  return { by, value, all }
}

describe('isDroppableGroupBy', () => {
  it('accepts drops on status, priority and assignee boards only', () => {
    expect(isDroppableGroupBy('status')).toBe(true)
    expect(isDroppableGroupBy('priority')).toBe(true)
    expect(isDroppableGroupBy('assignee')).toBe(true)
    expect(isDroppableGroupBy('dueDate')).toBe(false)
    expect(isDroppableGroupBy('project')).toBe(false)
    expect(isDroppableGroupBy('tags')).toBe(false)
    expect(isDroppableGroupBy('none')).toBe(false)
  })
})

describe('dropAction', () => {
  const task = makeTask({ name: 'T1', status: 'Open', priority: 'Medium', assignees: [USERS.arun] })

  it('changes the status when dropped into another status column', () => {
    expect(dropAction(task, group('status', 'Working'))).toEqual({ kind: 'status', status: 'Working' })
  })

  it('is a no-op when the task is already in the column (incl. Overdue merged into To Do)', () => {
    const overdue = makeTask({ name: 'T2', status: 'Overdue' })
    expect(dropAction(task, group('status', 'Open', [task]))).toBeNull()
    expect(dropAction(overdue, group('status', 'Open', [overdue]))).toBeNull()
  })

  it('changes the priority (null for the No priority column)', () => {
    expect(dropAction(task, group('priority', 'Urgent'))).toEqual({ kind: 'priority', priority: 'Urgent' })
    expect(dropAction(task, group('priority', null))).toEqual({ kind: 'priority', priority: null })
    expect(dropAction(task, group('priority', 'Medium'))).toBeNull()
  })

  it('replaces the assignees with the column user, or clears them for Unassigned', () => {
    expect(dropAction(task, group('assignee', USERS.priya))).toEqual({ kind: 'assignee', assignees: [USERS.priya] })
    expect(dropAction(task, { by: 'assignee', value: null, all: [] })).toEqual({ kind: 'assignee', assignees: [] })
    expect(dropAction(task, group('assignee', USERS.arun))).toBeNull()
    expect(dropAction(makeTask({ name: 'T3', assignees: [] }), { by: 'assignee', value: null, all: [] })).toBeNull()
    expect(UNASSIGNED).toBeTruthy()
  })

  it('does nothing on view-only boards', () => {
    expect(dropAction(task, group('dueDate', 'today'))).toBeNull()
    expect(dropAction(task, group('tags', 'safety'))).toBeNull()
    expect(dropAction(task, group('project', 'PROJ-0002'))).toBeNull()
    expect(dropAction(task, group('none', null))).toBeNull()
  })
})

describe('quickAddPresets', () => {
  it('presets the column value and hides the add row for closed statuses', () => {
    expect(quickAddPresets(group('status', 'Working'), TODAY)).toEqual({ status: 'Working' })
    expect(quickAddPresets(group('status', 'Completed'), TODAY)).toBeNull()
    expect(quickAddPresets(group('status', 'Cancelled'), TODAY)).toBeNull()
    expect(quickAddPresets(group('priority', 'High'), TODAY)).toEqual({ priority: 'High' })
    expect(quickAddPresets(group('priority', null), TODAY)).toEqual({})
    expect(quickAddPresets(group('assignee', USERS.vijay), TODAY)).toEqual({ assignees: [USERS.vijay] })
    expect(quickAddPresets(group('tags', 'safety'), TODAY)).toEqual({ tags: ['safety'] })
    expect(quickAddPresets(group('project', 'PROJ-0001'), TODAY)).toEqual({ project: 'PROJ-0001' })
    expect(quickAddPresets(group('none', null), TODAY)).toEqual({})
  })

  it('maps due buckets to dates (today, tomorrow, end of this / next week)', () => {
    // TODAY is Wed 2026-10-14; the week ends Sun 18, the next one Sun 25.
    expect(quickAddPresets(group('dueDate', 'today'), TODAY)).toEqual({ exp_end_date: '2026-10-14 00:00:00' })
    expect(quickAddPresets(group('dueDate', 'tomorrow'), TODAY)).toEqual({ exp_end_date: '2026-10-15 00:00:00' })
    expect(quickAddPresets(group('dueDate', 'this_week'), TODAY)).toEqual({ exp_end_date: '2026-10-18 00:00:00' })
    expect(quickAddPresets(group('dueDate', 'next_week'), TODAY)).toEqual({ exp_end_date: '2026-10-25 00:00:00' })
    expect(quickAddPresets(group('dueDate', 'overdue'), TODAY)).toEqual({})
    expect(quickAddPresets(group('dueDate', 'none'), TODAY)).toEqual({})
  })
})

describe('subtaskProgress', () => {
  it('counts closed children', () => {
    expect(subtaskProgress(undefined)).toBeNull()
    expect(subtaskProgress([])).toBeNull()
    const kids = [makeTask({ name: 'C1', status: 'Completed' }), makeTask({ name: 'C2', status: 'Cancelled' }), makeTask({ name: 'C3', status: 'Working' })]
    expect(subtaskProgress(kids)).toEqual({ total: 3, done: 2, percent: 67 })
  })
})
