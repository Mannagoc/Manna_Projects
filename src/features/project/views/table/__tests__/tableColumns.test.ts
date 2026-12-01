import { describe, expect, it } from 'vitest'
import { DEFAULT_TABLE_COLUMNS } from '@/domain/constants'
import { toCsv } from '@/lib/csv'
import { FULL_NAMES, TODAY, USERS, dt, makeProject, makeTask, makeUser } from '@/test/fixtures'
import { MAX_COLUMN_WIDTH, cellText, columnWidth, csvColumnsFor, moveColumn, rowWidth, tableLayoutKey, visibleTableColumns, type CellTextContext } from '../tableColumns'

describe('visibleTableColumns', () => {
  it('drops the Name column, unknown keys and (inside a project) the Project column', () => {
    expect(visibleTableColumns(['subject', 'status', 'bogus', 'project', 'assignees'], [], true)).toEqual(['status', 'assignees'])
    expect(visibleTableColumns(['status', 'project'], [], false)).toEqual(['status', 'project'])
  })

  it('follows the persisted order and keeps unknown columns in view-state order after it', () => {
    expect(visibleTableColumns(['status', 'assignees', 'exp_end_date', 'priority'], ['priority', 'status'], true)).toEqual(['priority', 'status', 'assignees', 'exp_end_date'])
    expect(visibleTableColumns(['status', 'status', 'priority'], [], true)).toEqual(['status', 'priority'])
  })

  it('keeps the view state order when nothing is persisted', () => {
    const cols = visibleTableColumns([...DEFAULT_TABLE_COLUMNS], [], false)
    expect(cols).toEqual([...DEFAULT_TABLE_COLUMNS])
  })
})

describe('columnWidth / rowWidth', () => {
  it('uses the default width, clamps stored widths to the minimum and the maximum', () => {
    expect(columnWidth('status', {})).toBe(130)
    expect(columnWidth('status', { status: 20 })).toBe(100)
    expect(columnWidth('status', { status: 5000 })).toBe(MAX_COLUMN_WIDTH)
    expect(columnWidth('status', { status: 160.4 })).toBe(160)
    expect(columnWidth('status', { status: Number.NaN })).toBe(130)
    expect(columnWidth('unknown', {})).toBe(120)
  })

  it('adds the leading cell, the Name column and every column', () => {
    expect(rowWidth(['status', 'priority'], { subject: 300 }, 36)).toBe(36 + 300 + 130 + 100)
  })
})

describe('moveColumn', () => {
  it('swaps with the neighbour and ignores moves past the edges', () => {
    expect(moveColumn(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moveColumn(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b'])
    expect(moveColumn(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c'])
    expect(moveColumn(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c'])
    expect(moveColumn(['a', 'b', 'c'], 'zz', 1)).toEqual(['a', 'b', 'c'])
  })
})

describe('cellText / csvColumnsFor', () => {
  const parent = makeTask({ name: 'P1', subject: 'Parent task' })
  const task = makeTask({
    name: 'T1',
    subject: 'Wire the panel',
    status: 'Working',
    priority: 'High',
    assignees: [USERS.arun, USERS.priya],
    tags: ['electrical', 'safety'],
    project: 'PROJ-0001',
    parent_task: 'P1',
    exp_start_date: dt('2026-10-10'),
    exp_end_date: dt('2026-10-20', '17:00:00'),
    expected_time: 2.5,
    actual_time: 1,
    progress: 40,
    is_milestone: true,
    creation: dt('2026-10-01', '09:00:00'),
    modified: dt('2026-10-13', '09:00:00'),
  })
  const ctx: CellTextContext = {
    today: TODAY,
    users: new Map([makeUser(USERS.arun), makeUser(USERS.priya)].map((u) => [u.name, u])),
    projects: new Map([['PROJ-0001', makeProject({ name: 'PROJ-0001', project_name: 'Grinder line' })]]),
    tracked: new Map([['T1', 3.25]]),
    tasks: new Map([['P1', parent]]),
  }

  it('renders every column as plain text', () => {
    expect(cellText(task, 'subject', ctx)).toBe('Wire the panel')
    expect(cellText(task, 'status', ctx)).toBe('In Progress')
    expect(cellText(task, 'assignees', ctx)).toBe(`${FULL_NAMES[USERS.arun]}; ${FULL_NAMES[USERS.priya]}`)
    expect(cellText(task, 'exp_start_date', ctx)).toBe('2026-10-10')
    expect(cellText(task, 'exp_end_date', ctx)).toBe('2026-10-20')
    expect(cellText(task, 'priority', ctx)).toBe('High')
    expect(cellText(task, 'tags', ctx)).toBe('electrical; safety')
    expect(cellText(task, 'expected_time', ctx)).toBe('2h 30m')
    expect(cellText(task, 'tracked', ctx)).toBe('3h 15m')
    expect(cellText(task, 'tracked', { ...ctx, tracked: undefined })).toBe('1h')
    expect(cellText(task, 'progress', ctx)).toBe('40%')
    expect(cellText(task, 'project', ctx)).toBe('Grinder line')
    expect(cellText(task, 'is_milestone', ctx)).toBe('Yes')
    expect(cellText(task, 'parent_task', ctx)).toBe('Parent task')
    expect(cellText(task, 'creation', ctx)).toBe('2026-10-01')
    expect(cellText(task, 'name', ctx)).toBe('T1')
    expect(cellText(task, 'completed_on', ctx)).toBe('')
    expect(cellText(task, 'nope', ctx)).toBe('')
  })

  it('exports Name first, the visible columns, then the ID', () => {
    const columns = csvColumnsFor(['status', 'priority', 'name'], ctx)
    expect(columns.map((c) => c.header)).toEqual(['Name', 'Status', 'Priority', 'ID'])
    const csv = toCsv([task], columns)
    expect(csv.split('\r\n')).toEqual(['Name,Status,Priority,ID', 'Wire the panel,In Progress,High,T1'])
  })
})

describe('tableLayoutKey', () => {
  it('is scoped', () => {
    expect(tableLayoutKey('PROJ-0001')).not.toBe(tableLayoutKey('everything'))
  })
})
