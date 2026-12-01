import { describe, expect, it } from 'vitest'
import type { FilterOp, FilterRule, FilterValue, SortBy, Task, TaskPriority } from '@/domain/types'
import type { ViewContext } from '@/domain/views'
import {
  DUE_BUCKETS,
  ME,
  UNASSIGNED,
  activeFilterCount,
  applyFilters,
  applyViewPipeline,
  applyViewState,
  arrangeSubtasks,
  childrenMap,
  defaultViewState,
  dueBucket,
  groupTasks,
  hideClosed,
  makeRule,
  matchesRule,
  meMode,
  priorityMeta,
  searchTasks,
  sortTasks,
  statusMeta,
} from '@/domain/views'
import { DEFAULT_EVERYTHING_COLUMNS, DEFAULT_LIST_COLUMNS, colorForString } from '@/domain/constants'
import { TODAY, USERS, dt, makeProject, makeTask, makeUser, shuffle } from '@/test/fixtures'

// ---------------------------------------------------------------------------
// Fixture: nine tasks covering every status, priority, due bucket and tag case.
// TODAY is Wed 2026-10-14; the week runs Mon 12 → Sun 18.
// ---------------------------------------------------------------------------

const P1 = 'PROJ-0001'
const P2 = 'PROJ-0002'
const projects = [makeProject({ name: P1, project_name: 'Zeta line' }), makeProject({ name: P2, project_name: 'Alpha rollout' })]
const users = [makeUser(USERS.arun), makeUser(USERS.priya), makeUser(USERS.vijay)]
const ctx: ViewContext = { today: TODAY, me: USERS.arun, users, projects }

const t1 = makeTask({
  name: 'T1',
  subject: 'Alpha',
  status: 'Open',
  priority: 'High',
  assignees: [USERS.arun],
  tags: ['safety'],
  project: P1,
  exp_start_date: dt('2026-10-13'),
  exp_end_date: dt(TODAY, '17:00:00'),
  creation: dt('2026-10-01', '09:00:00'),
  modified: dt('2026-10-13', '09:00:00'),
  progress: 10,
  expected_time: 4,
})
const t2 = makeTask({
  name: 'T2',
  subject: 'bravo',
  status: 'Working',
  priority: 'Urgent',
  assignees: [USERS.arun, USERS.priya],
  tags: ['safety', 'quality'],
  project: P1,
  exp_start_date: dt('2026-10-05'),
  exp_end_date: dt('2026-10-12'), // overdue (Monday of this week)
  creation: dt('2026-10-02', '09:00:00'),
  modified: dt('2026-10-14', '09:00:00'),
  progress: 50,
  expected_time: 8,
})
const t3 = makeTask({
  name: 'T3',
  subject: 'Charlie',
  status: 'Completed',
  priority: 'Low',
  project: P2,
  exp_end_date: dt('2026-10-09'), // past but closed → not overdue
  completed_on: '2026-10-09',
  creation: dt('2026-10-03', '09:00:00'),
  modified: dt('2026-10-09', '17:30:00'),
  progress: 100,
  expected_time: 2,
})
const t4 = makeTask({
  name: 'T4',
  subject: 'delta',
  status: 'Open',
  priority: 'Medium',
  assignees: [USERS.priya],
  project: P2,
  description: '<p>Reconcile <b>GSTIN</b> numbers</p>',
  exp_end_date: dt('2026-10-15'), // tomorrow
  creation: dt('2026-10-04', '09:00:00'),
  modified: dt('2026-10-10', '09:00:00'),
  progress: 0,
  expected_time: 1,
})
const t5 = makeTask({
  name: 'T5',
  subject: 'Echo',
  status: 'Pending Review',
  priority: 'Medium',
  tags: ['quality'],
  project: null,
  creation: dt('2026-10-05', '09:00:00'),
  modified: dt('2026-10-11', '09:00:00'),
  progress: 90,
  expected_time: 3,
})
const t6 = makeTask({
  name: 'T6',
  subject: 'foxtrot',
  status: 'Overdue',
  priority: 'High',
  assignees: [USERS.vijay],
  project: P1,
  exp_start_date: dt('2026-10-01'),
  exp_end_date: dt('2026-10-04'),
  creation: dt('2026-10-06', '09:00:00'),
  modified: dt('2026-10-12', '09:00:00'),
  progress: 20,
  expected_time: 16,
})
const t7 = makeTask({
  name: 'T7',
  subject: 'Golf',
  status: 'Open',
  priority: 'Low',
  assignees: [USERS.arun],
  project: P1,
  exp_end_date: dt('2026-10-17'), // Saturday, still this week
  creation: dt('2026-10-07', '09:00:00'),
  modified: dt('2026-10-08', '09:00:00'),
  progress: 0,
  expected_time: 5,
})
const t8 = makeTask({
  name: 'T8',
  subject: 'hotel',
  status: 'Cancelled',
  priority: 'Medium',
  project: P2,
  exp_end_date: dt('2026-10-23'), // next week
  creation: dt('2026-10-08', '09:00:00'),
  modified: dt('2026-10-09', '09:00:00'),
  progress: 0,
  expected_time: 0,
})
const t9 = makeTask({
  name: 'T9',
  subject: 'India',
  status: 'Open',
  priority: 'Medium',
  project: P1,
  exp_start_date: dt('2026-10-30'),
  exp_end_date: dt('2026-11-03'), // later
  creation: dt('2026-10-09', '09:00:00'),
  modified: dt('2026-10-09', '10:00:00'),
  progress: 0,
  expected_time: 0,
})
const tasks = [t1, t2, t3, t4, t5, t6, t7, t8, t9]

const names = (list: Task[]) => list.map((t) => t.name)
const rule = (field: FilterRule['field'], op: FilterOp, value?: FilterValue): FilterRule => ({ id: `${field}-${op}`, field, op, value: value ?? null })
const filter = (field: FilterRule['field'], op: FilterOp, value?: FilterValue, c: ViewContext = ctx) => names(applyFilters(tasks, [rule(field, op, value)], c))

describe('views: filters by status / priority / project', () => {
  it('status in / not_in / is / is_not', () => {
    expect(filter('status', 'in', ['Open'])).toEqual(['T1', 'T4', 'T7', 'T9'])
    expect(filter('status', 'in', ['Open', 'Overdue'])).toEqual(['T1', 'T4', 'T6', 'T7', 'T9'])
    expect(filter('status', 'not_in', ['Open', 'Working'])).toEqual(['T3', 'T5', 'T6', 'T8'])
    expect(filter('status', 'is', 'Completed')).toEqual(['T3'])
    expect(filter('status', 'is_not', 'Completed')).toHaveLength(8)
    expect(filter('status', 'in', [])).toHaveLength(9) // empty list = no constraint
  })

  it('priority in / not_in / is', () => {
    expect(filter('priority', 'in', ['Urgent', 'High'])).toEqual(['T1', 'T2', 'T6'])
    expect(filter('priority', 'not_in', ['Medium'])).toEqual(['T1', 'T2', 'T3', 'T6', 'T7'])
    expect(filter('priority', 'is', 'Low')).toEqual(['T3', 'T7'])
    expect(filter('priority', 'is_not_set')).toEqual([])
    const noPriority = { ...makeTask({ name: 'NP' }), priority: null as unknown as TaskPriority }
    expect(names(applyFilters([noPriority, t1], [rule('priority', 'is_not_set')], ctx))).toEqual(['NP'])
  })

  it('project in / not_in (a task without a project matches not_in)', () => {
    expect(filter('project', 'in', [P1])).toEqual(['T1', 'T2', 'T6', 'T7', 'T9'])
    expect(filter('project', 'not_in', [P1])).toEqual(['T3', 'T4', 'T5', 'T8'])
    expect(filter('project', 'is', P2)).toEqual(['T3', 'T4', 'T8'])
  })
})

describe('views: filters by assignee', () => {
  it('in / not_in / is_set / is_not_set over multi-assignee tasks', () => {
    expect(filter('assignee', 'in', [USERS.arun])).toEqual(['T1', 'T2', 'T7'])
    expect(filter('assignee', 'in', [USERS.priya])).toEqual(['T2', 'T4'])
    expect(filter('assignee', 'in', [USERS.priya, USERS.vijay])).toEqual(['T2', 'T4', 'T6'])
    expect(filter('assignee', 'not_in', [USERS.arun])).toEqual(['T3', 'T4', 'T5', 'T6', 'T8', 'T9'])
    expect(filter('assignee', 'is_set')).toEqual(['T1', 'T2', 'T4', 'T6', 'T7'])
    expect(filter('assignee', 'is_not_set')).toEqual(['T3', 'T5', 'T8', 'T9'])
    expect(filter('assignee', 'is', USERS.vijay)).toEqual(['T6'])
  })

  it('resolves the "me" sentinel against ctx.me', () => {
    expect(filter('assignee', 'in', [ME])).toEqual(['T1', 'T2', 'T7'])
    expect(filter('assignee', 'in', [ME], { ...ctx, me: USERS.priya })).toEqual(['T2', 'T4'])
    expect(filter('assignee', 'not_in', [ME], { ...ctx, me: USERS.priya })).toEqual(['T1', 'T3', 'T5', 'T6', 'T7', 'T8', 'T9'])
  })

  it('supports the UNASSIGNED sentinel alone and mixed with users', () => {
    expect(filter('assignee', 'in', [UNASSIGNED])).toEqual(['T3', 'T5', 'T8', 'T9'])
    expect(filter('assignee', 'in', [UNASSIGNED, USERS.vijay])).toEqual(['T3', 'T5', 'T6', 'T8', 'T9'])
    expect(filter('assignee', 'not_in', [UNASSIGNED])).toEqual(['T1', 'T2', 'T4', 'T6', 'T7'])
    expect(filter('assignee', 'not_in', [UNASSIGNED, USERS.arun])).toEqual(['T4', 'T6'])
  })
})

describe('views: filters by tag', () => {
  it('in / not_in / is_set / is_not_set over multi-tag tasks', () => {
    expect(filter('tag', 'in', ['quality'])).toEqual(['T2', 'T5'])
    expect(filter('tag', 'in', ['safety', 'quality'])).toEqual(['T1', 'T2', 'T5'])
    expect(filter('tag', 'not_in', ['safety'])).toEqual(['T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9'])
    expect(filter('tag', 'is_set')).toEqual(['T1', 'T2', 'T5'])
    expect(filter('tag', 'is_not_set')).toEqual(['T3', 'T4', 'T6', 'T7', 'T8', 'T9'])
    expect(filter('tag', 'contains', ['QUAL'])).toEqual(['T2', 'T5'])
  })
})

describe('views: filters by due date', () => {
  it('overdue = open tasks past due (closed ones excluded, Overdue status not required)', () => {
    expect(filter('due', 'overdue')).toEqual(['T2', 'T6'])
  })

  it('today / tomorrow', () => {
    expect(filter('due', 'today')).toEqual(['T1'])
    expect(filter('due', 'tomorrow')).toEqual(['T4'])
  })

  it('this_week (Mon 12 → Sun 18, including days already past) and next_7_days (today → today+7)', () => {
    expect(filter('due', 'this_week')).toEqual(['T1', 'T2', 'T4', 'T7'])
    expect(filter('due', 'next_7_days')).toEqual(['T1', 'T4', 'T7'])
    const edge = makeTask({ name: 'E', exp_end_date: dt('2026-10-21') }) // today + 7, inclusive
    const past = makeTask({ name: 'P', exp_end_date: dt('2026-10-22') })
    expect(names(applyFilters([edge, past], [rule('due', 'next_7_days')], ctx))).toEqual(['E'])
  })

  it('no_date / is_not_set / is_set', () => {
    expect(filter('due', 'no_date')).toEqual(['T5'])
    expect(filter('due', 'is_not_set')).toEqual(['T5'])
    expect(filter('due', 'is_set')).toHaveLength(8)
  })

  it('before / after are exclusive; between is inclusive and accepts an open end', () => {
    expect(filter('due', 'before', '2026-10-10')).toEqual(['T3', 'T6'])
    expect(filter('due', 'before', '2026-10-09')).toEqual(['T6'])
    expect(filter('due', 'after', '2026-10-20')).toEqual(['T8', 'T9'])
    expect(filter('due', 'after', '2026-10-23')).toEqual(['T9'])
    expect(filter('due', 'between', ['2026-10-14', '2026-10-17'])).toEqual(['T1', 'T4', 'T7'])
    expect(filter('due', 'between', [null as unknown as string, '2026-10-09'])).toEqual(['T3', 'T6'])
    expect(filter('due', 'between', ['2026-10-23', null as unknown as string])).toEqual(['T8', 'T9'])
    expect(filter('due', 'is', '2026-10-15')).toEqual(['T4'])
    expect(filter('due', 'before')).toEqual([]) // no bound → nothing matches
  })

  it('the same date ops work on the start date', () => {
    expect(filter('start', 'this_week')).toEqual(['T1'])
    expect(filter('start', 'no_date')).toEqual(['T3', 'T4', 'T5', 'T7', 'T8'])
    expect(filter('start', 'before', '2026-10-06')).toEqual(['T2', 'T6'])
    expect(filter('start', 'after', '2026-10-13')).toEqual(['T9'])
    expect(filter('start', 'is_set')).toEqual(['T1', 'T2', 'T6', 'T9'])
  })
})

describe('views: search', () => {
  it('matches the subject case-insensitively, by substring', () => {
    expect(filter('search', 'contains', 'ALPHA')).toEqual(['T1'])
    expect(filter('search', 'contains', 'arl')).toEqual(['T3'])
    expect(names(searchTasks(tasks, 'BRAVO'))).toEqual(['T2'])
    expect(names(searchTasks(tasks, '  '))).toHaveLength(9)
    expect(searchTasks(tasks, 'zzz')).toEqual([])
  })

  it('also matches the task id, tags and description, and ANDs several words', () => {
    expect(names(searchTasks(tasks, 't9'))).toEqual(['T9'])
    expect(names(searchTasks(tasks, 'quality'))).toEqual(['T2', 'T5'])
    expect(names(searchTasks(tasks, 'gstin'))).toEqual(['T4'])
    expect(names(searchTasks(tasks, 'gol f'))).toEqual(['T7'])
    expect(names(searchTasks(tasks, 'alpha delta'))).toEqual([])
  })
})

describe('views: applyFilters / meMode / hideClosed / pipeline', () => {
  it('ANDs every rule and returns the input untouched when there are no rules', () => {
    const both = applyFilters(tasks, [rule('status', 'in', ['Open']), rule('assignee', 'in', [USERS.arun])], ctx)
    expect(names(both)).toEqual(['T1', 'T7'])
    expect(applyFilters(tasks, [], ctx)).toBe(tasks)
    expect(matchesRule(t1, rule('status', 'in', ['Open']), ctx)).toBe(true)
    expect(matchesRule(t1, rule('status', 'in', ['Working']), ctx)).toBe(false)
  })

  it('meMode keeps only my tasks and is empty when I am unknown', () => {
    expect(names(meMode(tasks, USERS.arun))).toEqual(['T1', 'T2', 'T7'])
    expect(names(meMode(tasks, USERS.priya))).toEqual(['T2', 'T4'])
    expect(meMode(tasks, null)).toEqual([])
    expect(meMode(tasks, '')).toEqual([])
  })

  it('hideClosed drops Completed and Cancelled', () => {
    expect(names(hideClosed(tasks))).toEqual(['T1', 'T2', 'T4', 'T5', 'T6', 'T7', 'T9'])
  })

  it('applyViewPipeline = filters → search → me → closed → sort', () => {
    const state = defaultViewState('everything')
    expect(names(applyViewPipeline(tasks, state, ctx))).toEqual(['T6', 'T2', 'T1', 'T4', 'T7', 'T9', 'T5'])
    expect(names(applyViewPipeline(tasks, { ...state, showClosed: true }, ctx))).toEqual(['T6', 'T3', 'T2', 'T1', 'T4', 'T7', 'T8', 'T9', 'T5'])
    expect(names(applyViewPipeline(tasks, { ...state, meMode: true }, ctx))).toEqual(['T2', 'T1', 'T7'])
    expect(names(applyViewPipeline(tasks, { ...state, search: 'a', filters: [rule('priority', 'in', ['High'])] }, ctx))).toEqual(['T1'])
    expect(names(applyViewPipeline(tasks, { ...state, sortBy: 'subject', sortDir: 'desc' }, ctx))).toEqual(['T9', 'T7', 'T6', 'T5', 'T4', 'T2', 'T1'])
  })

  it('applyViewState groups the pipeline result', () => {
    const groups = applyViewState(tasks, { ...defaultViewState('everything'), groupBy: 'assignee' }, { ...ctx, includeEmptyGroups: false })
    expect(groups.map((g) => [g.label, names(g.items)])).toEqual([
      ['Arun Krishnan', ['T2', 'T1', 'T7']],
      ['Priya Nair', ['T2', 'T4']],
      ['Vijay Kumar', ['T6']],
      ['Unassigned', ['T9', 'T5']],
    ])
  })
})

describe('views: sortTasks', () => {
  const sorted = (by: SortBy, dir: 'asc' | 'desc' = 'asc', c: ViewContext | undefined = ctx) => names(sortTasks(tasks, by, dir, c))

  it('status follows the canonical order; ties by subject', () => {
    expect(sorted('status')).toEqual(['T1', 'T4', 'T7', 'T9', 'T2', 'T5', 'T6', 'T3', 'T8'])
    expect(sorted('status', 'desc')).toEqual(['T8', 'T3', 'T6', 'T5', 'T2', 'T9', 'T7', 'T4', 'T1'])
  })

  it('priority asc puts the most urgent first', () => {
    expect(sorted('priority')).toEqual(['T2', 'T1', 'T6', 'T4', 'T5', 'T8', 'T9', 'T3', 'T7'])
    expect(sorted('priority', 'desc')).toEqual(['T7', 'T3', 'T9', 'T8', 'T5', 'T4', 'T6', 'T1', 'T2'])
  })

  it('due: ascending/descending by date with null dues always last', () => {
    expect(sorted('due')).toEqual(['T6', 'T3', 'T2', 'T1', 'T4', 'T7', 'T8', 'T9', 'T5'])
    expect(sorted('due', 'desc')).toEqual(['T9', 'T8', 'T7', 'T4', 'T1', 'T2', 'T3', 'T6', 'T5'])
  })

  it('start: like due, nulls last in both directions', () => {
    expect(sorted('start')).toEqual(['T6', 'T2', 'T1', 'T9', 'T3', 'T4', 'T5', 'T7', 'T8'])
    expect(sorted('start', 'desc').slice(0, 4)).toEqual(['T9', 'T1', 'T2', 'T6'])
    expect(sorted('start', 'desc').slice(4)).toEqual(['T3', 'T4', 'T5', 'T7', 'T8'])
  })

  it('created / modified by timestamp', () => {
    expect(sorted('created')).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9'])
    expect(sorted('created', 'desc')).toEqual(['T9', 'T8', 'T7', 'T6', 'T5', 'T4', 'T3', 'T2', 'T1'])
    expect(sorted('modified')).toEqual(['T7', 'T3', 'T8', 'T9', 'T4', 'T5', 'T6', 'T1', 'T2'])
  })

  it('subject is case-insensitive and numeric-aware', () => {
    expect(sorted('subject')).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9'])
    const numbered = [makeTask({ name: 'A', subject: 'Task 10' }), makeTask({ name: 'B', subject: 'task 2' }), makeTask({ name: 'C', subject: 'Task 1' })]
    expect(names(sortTasks(numbered, 'subject'))).toEqual(['C', 'B', 'A'])
  })

  it('progress and estimate numerically, ties by subject', () => {
    expect(sorted('progress')).toEqual(['T4', 'T7', 'T8', 'T9', 'T1', 'T6', 'T2', 'T5', 'T3'])
    expect(sorted('estimate')).toEqual(['T8', 'T9', 'T4', 'T3', 'T5', 'T1', 'T7', 'T2', 'T6'])
    expect(sorted('estimate', 'desc')[0]).toBe('T6')
  })

  it('assignee by the first assignee’s display name (unassigned first in asc)', () => {
    expect(sorted('assignee')).toEqual(['T3', 'T5', 'T8', 'T9', 'T1', 'T2', 'T7', 'T4', 'T6'])
    expect(sorted('assignee', 'asc', undefined)).toEqual(['T3', 'T5', 'T8', 'T9', 'T1', 'T2', 'T7', 'T4', 'T6']) // ids sort the same here
    const swapped = { ...ctx, users: [makeUser(USERS.arun, 'Zed'), makeUser(USERS.priya, 'Amy'), makeUser(USERS.vijay, 'Bob')] }
    expect(sorted('assignee', 'asc', swapped)).toEqual(['T3', 'T5', 'T8', 'T9', 'T4', 'T6', 'T1', 'T2', 'T7'])
  })

  it('is deterministic regardless of input order and never mutates the input', () => {
    const input = shuffle(tasks)
    const snapshot = names(input)
    for (const by of ['status', 'priority', 'due', 'start', 'created', 'modified', 'subject', 'progress', 'estimate', 'assignee'] as SortBy[]) {
      expect(names(sortTasks(input, by, 'asc', ctx))).toEqual(names(sortTasks(tasks, by, 'asc', ctx)))
      expect(names(sortTasks(input, by, 'desc', ctx))).toEqual(names(sortTasks(tasks, by, 'desc', ctx)))
    }
    expect(names(input)).toEqual(snapshot)
  })

  it('breaks full ties by subject, then by name', () => {
    const a = makeTask({ name: 'TASK-2026-00002', subject: 'Same', exp_end_date: dt(TODAY) })
    const b = makeTask({ name: 'TASK-2026-00001', subject: 'Same', exp_end_date: dt(TODAY) })
    const c = makeTask({ name: 'TASK-2026-00003', subject: 'Earlier', exp_end_date: dt(TODAY) })
    expect(names(sortTasks([a, b, c], 'due'))).toEqual(['TASK-2026-00003', 'TASK-2026-00001', 'TASK-2026-00002'])
    expect(names(sortTasks([a, b, c], 'progress'))).toEqual(['TASK-2026-00003', 'TASK-2026-00001', 'TASK-2026-00002'])
  })
})

describe('views: groupTasks', () => {
  const labels = (groups: ReturnType<typeof groupTasks>) => groups.map((g) => [g.key, names(g.all)] as const)

  it('status: canonical order, Overdue merged into "To Do", empty groups kept', () => {
    const groups = groupTasks(tasks, 'status', ctx)
    expect(groups.map((g) => g.key)).toEqual(['Open', 'Working', 'Pending Review', 'Completed', 'Cancelled'])
    expect(labels(groups)).toEqual([
      ['Open', ['T1', 'T4', 'T6', 'T7', 'T9']],
      ['Working', ['T2']],
      ['Pending Review', ['T5']],
      ['Completed', ['T3']],
      ['Cancelled', ['T8']],
    ])
    expect(groups[0]).toMatchObject({ label: 'To Do', color: '#87909e', by: 'status', value: 'Open' })
    expect(groupTasks([t1], 'status', ctx).map((g) => g.all.length)).toEqual([1, 0, 0, 0, 0])
  })

  it('status: includeEmptyGroups=false drops empty ones; mergeOverdue=false keeps a separate Overdue group', () => {
    expect(groupTasks([t1], 'status', { ...ctx, includeEmptyGroups: false }).map((g) => g.key)).toEqual(['Open'])
    const split = groupTasks(tasks, 'status', { ...ctx, mergeOverdue: false })
    expect(split.map((g) => g.key)).toEqual(['Open', 'Working', 'Pending Review', 'Overdue', 'Completed', 'Cancelled'])
    expect(names(split[0]!.all)).toEqual(['T1', 'T4', 'T7', 'T9'])
    expect(names(split[3]!.all)).toEqual(['T6'])
  })

  it('priority: Urgent → High → Normal → Low (+ "No priority" only when needed)', () => {
    const groups = groupTasks(tasks, 'priority', ctx)
    expect(groups.map((g) => [g.key, g.label])).toEqual([
      ['Urgent', 'Urgent'],
      ['High', 'High'],
      ['Medium', 'Normal'],
      ['Low', 'Low'],
    ])
    expect(labels(groups)).toEqual([
      ['Urgent', ['T2']],
      ['High', ['T1', 'T6']],
      ['Medium', ['T4', 'T5', 'T8', 'T9']],
      ['Low', ['T3', 'T7']],
    ])
    const noPriority = { ...makeTask({ name: 'NP' }), priority: null as unknown as TaskPriority }
    const withNone = groupTasks([noPriority], 'priority', ctx)
    expect(withNone[withNone.length - 1]).toMatchObject({ key: 'none', label: 'No priority', value: null })
    expect(names(withNone[withNone.length - 1]!.all)).toEqual(['NP'])
  })

  it('assignee: a multi-assignee task appears in every one of its groups; Unassigned last', () => {
    const groups = groupTasks(tasks, 'assignee', ctx)
    expect(labels(groups)).toEqual([
      [USERS.arun, ['T1', 'T2', 'T7']],
      [USERS.priya, ['T2', 'T4']],
      [USERS.vijay, ['T6']],
      [UNASSIGNED, ['T3', 'T5', 'T8', 'T9']],
    ])
    expect(groups[0]).toMatchObject({ label: 'Arun Krishnan', color: colorForString(USERS.arun), by: 'assignee', value: USERS.arun })
    expect(groups[3]).toMatchObject({ label: 'Unassigned', value: null })
  })

  it('assignee: groups are ordered by display name and fall back to the id without ctx.users', () => {
    const swapped = { ...ctx, users: [makeUser(USERS.arun, 'Zed'), makeUser(USERS.priya, 'Amy'), makeUser(USERS.vijay, 'Bob')] }
    expect(groupTasks(tasks, 'assignee', swapped).map((g) => g.label)).toEqual(['Amy', 'Bob', 'Zed', 'Unassigned'])
    expect(groupTasks(tasks, 'assignee', { today: TODAY }).map((g) => g.label)).toEqual([USERS.arun, USERS.priya, USERS.vijay, 'Unassigned'])
    expect(groupTasks([t1], 'assignee', { ...ctx, includeEmptyGroups: false }).map((g) => g.key)).toEqual([USERS.arun])
    expect(groupTasks([t1], 'assignee', ctx).map((g) => g.key)).toEqual([USERS.arun, UNASSIGNED]) // empty Unassigned kept for "+ Add task"
  })

  it('dueDate: buckets in order; a closed task with a past due is "later", not overdue', () => {
    const groups = groupTasks(tasks, 'dueDate', ctx)
    expect(groups.map((g) => g.key)).toEqual(DUE_BUCKETS.map((b) => b.key))
    expect(labels(groups)).toEqual([
      ['overdue', ['T2', 'T6']],
      ['today', ['T1']],
      ['tomorrow', ['T4']],
      ['this_week', ['T7']],
      ['next_week', ['T8']],
      ['later', ['T3', 'T9']],
      ['none', ['T5']],
    ])
    expect(dueBucket(t3, TODAY)).toBe('later')
    expect(dueBucket(makeTask({ exp_end_date: dt('2026-10-18') }), TODAY)).toBe('this_week') // Sunday
    expect(dueBucket(makeTask({ exp_end_date: dt('2026-10-19') }), TODAY)).toBe('next_week') // Monday
    expect(dueBucket(makeTask({ exp_end_date: dt('2026-10-25') }), TODAY)).toBe('next_week') // next Sunday
    expect(dueBucket(makeTask({ exp_end_date: dt('2026-10-26') }), TODAY)).toBe('later')
  })

  it('project: ordered by project title from ctx.projects, "No project" last', () => {
    const groups = groupTasks(tasks, 'project', ctx)
    expect(groups.map((g) => [g.key, g.label])).toEqual([
      [P2, 'Alpha rollout'],
      [P1, 'Zeta line'],
      ['none', 'No project'],
    ])
    expect(names(groups[0]!.all)).toEqual(['T3', 'T4', 'T8'])
    expect(names(groups[1]!.all)).toEqual(['T1', 'T2', 'T6', 'T7', 'T9'])
    expect(names(groups[2]!.all)).toEqual(['T5'])
    expect(groupTasks(tasks, 'project', { today: TODAY }).map((g) => g.label)).toEqual([P1, P2, 'No project'])
  })

  it('tags: a multi-tag task appears under each tag; "No tags" last', () => {
    const groups = groupTasks(tasks, 'tags', ctx)
    expect(labels(groups)).toEqual([
      ['quality', ['T2', 'T5']],
      ['safety', ['T1', 'T2']],
      ['none', ['T3', 'T4', 'T6', 'T7', 'T8', 'T9']],
    ])
    expect(groups[0]).toMatchObject({ label: 'quality', color: colorForString('quality'), value: 'quality', by: 'tags' })
  })

  it('none: a single "All tasks" group', () => {
    const groups = groupTasks(tasks, 'none', ctx)
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ key: 'all', label: 'All tasks', color: null, value: null, by: 'none' })
    expect(names(groups[0]!.all)).toEqual(names(tasks))
  })
})

describe('views: subtasks', () => {
  const parent = makeTask({ name: 'P', subject: 'Parent', is_group: true, assignees: [USERS.arun] })
  const c1 = makeTask({ name: 'C1', subject: 'Child 1', parent_task: 'P' })
  const c2 = makeTask({ name: 'C2', subject: 'Child 2', parent_task: 'P', status: 'Working' })
  const g1 = makeTask({ name: 'G1', subject: 'Grandchild', parent_task: 'C1' })
  const orphan = makeTask({ name: 'O', subject: 'Orphan', parent_task: 'MISSING' })
  const tree = [parent, c1, g1, c2, orphan]

  it('collapsed: only roots are rows; children keep their depth for the chevron', () => {
    const a = arrangeSubtasks(tree, 'collapsed')
    expect(names(a.items)).toEqual(['P', 'O'])
    expect(a.depth).toEqual({ P: 0, O: 0, C1: 1, C2: 1, G1: 2 })
    expect(names(a.children.P!)).toEqual(['C1', 'C2'])
    expect(names(a.children.C1!)).toEqual(['G1'])
  })

  it('expanded: depth-first rows with depths', () => {
    const a = arrangeSubtasks(tree, 'expanded')
    expect(names(a.items)).toEqual(['P', 'C1', 'G1', 'C2', 'O'])
    expect(a.depth).toEqual({ P: 0, C1: 1, G1: 2, C2: 1, O: 0 })
  })

  it('separate: every task is its own root', () => {
    const a = arrangeSubtasks(tree, 'separate')
    expect(names(a.items)).toEqual(['P', 'C1', 'G1', 'C2', 'O'])
    expect(Object.values(a.depth).every((d) => d === 0)).toBe(true)
    expect(a.children).toEqual({})
  })

  it('preserves the incoming order among siblings', () => {
    const reordered = [c2, parent, g1, c1]
    expect(names(arrangeSubtasks(reordered, 'expanded').items)).toEqual(['P', 'C2', 'C1', 'G1'])
  })

  it('groupTasks applies the mode per group; a child whose parent is in another group becomes a root there', () => {
    const collapsed = groupTasks(tree, 'status', { ...ctx, includeEmptyGroups: false }, 'collapsed')
    expect(collapsed.map((g) => [g.key, names(g.items)])).toEqual([
      ['Open', ['P', 'O']],
      ['Working', ['C2']],
    ])
    expect(names(collapsed[0]!.children.P!)).toEqual(['C1'])
    expect(collapsed[0]!.all).toHaveLength(4)
    const expanded = groupTasks(tree, 'status', { ...ctx, includeEmptyGroups: false }, 'expanded')
    expect(names(expanded[0]!.items)).toEqual(['P', 'C1', 'G1', 'O'])
    const separate = groupTasks(tree, 'none', ctx, 'separate')
    expect(names(separate[0]!.items)).toEqual(['P', 'C1', 'G1', 'C2', 'O'])
  })

  it('childrenMap indexes direct children by parent name', () => {
    const map = childrenMap(tree)
    expect(names(map.get('P')!)).toEqual(['C1', 'C2'])
    expect(names(map.get('C1')!)).toEqual(['G1'])
    expect(names(map.get('MISSING')!)).toEqual(['O'])
    expect(map.has('G1')).toBe(false)
  })
})

describe('views: ViewState helpers', () => {
  it('defaultViewState has the §7 shape; Everything adds the project column', () => {
    const everything = defaultViewState('everything')
    expect(everything).toEqual({
      view: 'list',
      groupBy: 'status',
      sortBy: 'due',
      sortDir: 'asc',
      filters: [],
      search: '',
      meMode: false,
      showClosed: false,
      subtasks: 'collapsed',
      columns: [...DEFAULT_EVERYTHING_COLUMNS],
    })
    expect(everything.columns[0]).toBe('project')
    const project = defaultViewState('PROJ-0001')
    expect(project.columns).toEqual([...DEFAULT_LIST_COLUMNS])
    expect(project.columns).not.toContain('project')
    expect(project.columns).not.toBe(DEFAULT_LIST_COLUMNS) // a fresh copy the store may mutate
    expect(defaultViewState('PROJ-0001').columns).not.toBe(project.columns)
  })

  it('activeFilterCount counts rules, a non-blank search and Me mode', () => {
    const s = defaultViewState('everything')
    expect(activeFilterCount(s)).toBe(0)
    expect(activeFilterCount({ ...s, search: '  ' })).toBe(0)
    expect(activeFilterCount({ ...s, search: 'x', meMode: true, filters: [rule('status', 'in', ['Open']), rule('tag', 'is_set')] })).toBe(4)
  })

  it('makeRule gives every rule a unique id and null-safe value', () => {
    const a = makeRule('status', 'in', ['Open'])
    const b = makeRule('status', 'in', ['Open'])
    expect(a.id).not.toBe(b.id)
    expect(a).toMatchObject({ field: 'status', op: 'in', value: ['Open'] })
    expect(makeRule('due', 'overdue').value).toBeNull()
  })

  it('statusMeta / priorityMeta expose labels and colours', () => {
    expect(statusMeta('Open')).toEqual({ label: 'To Do', color: '#87909e' })
    expect(statusMeta('Pending Review').label).toBe('In Review')
    expect(priorityMeta('Medium')).toEqual({ label: 'Normal', color: '#6fddff' })
    expect(priorityMeta(null)).toEqual({ label: 'No priority', color: '#d8d8d8' })
  })
})
