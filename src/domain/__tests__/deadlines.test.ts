import { describe, expect, it } from 'vitest'
import {
  type LatenessContext,
  burndownSeries,
  completionDate,
  completionOffset,
  daysLate,
  dueDate,
  extendedDays,
  extensionCount,
  extensions,
  isClosed,
  isDueToday,
  isOverdue,
  lateVsOriginal,
  moveCount,
  originalDue,
  personStats,
  projectStats,
  responsiblePeople,
  startDate,
  taskLateness,
} from '@/domain/deadlines'
import { completionComment, dueMovedComment, mentionHtml } from '@/domain/comments'
import {
  FULL_NAMES,
  TODAY,
  USERS,
  dt,
  makeComment,
  makeCompletedTask,
  makeDueMoveVersion,
  makeMeeting,
  makeProject,
  makeTask,
  makeTimeEntry,
  makeVersion,
} from '@/test/fixtures'

const pm = { name: USERS.pm, full_name: FULL_NAMES[USERS.pm]! }
const admin = { name: USERS.admin, full_name: FULL_NAMES[USERS.admin]! }
const arun = { name: USERS.arun, full_name: FULL_NAMES[USERS.arun]! }
const sneha = { name: USERS.sneha, full_name: FULL_NAMES[USERS.sneha]! }
const vijay = { name: USERS.vijay, full_name: FULL_NAMES[USERS.vijay]! }

describe('deadlines: basic accessors', () => {
  it('dueDate / startDate return the date part; isClosed follows the status', () => {
    const t = makeTask({ exp_start_date: dt('2026-10-01', '09:00:00'), exp_end_date: dt('2026-10-10', '17:00:00') })
    expect(dueDate(t)).toBe('2026-10-10')
    expect(startDate(t)).toBe('2026-10-01')
    expect(dueDate(makeTask())).toBeNull()
    expect(isClosed(makeTask({ status: 'Completed' }))).toBe(true)
    expect(isClosed(makeTask({ status: 'Cancelled' }))).toBe(true)
    expect(isClosed(makeTask({ status: 'Overdue' }))).toBe(false)
  })

  it('completionDate uses completed_on, falls back to modified, and is null unless Completed', () => {
    expect(completionDate(makeCompletedTask('2026-10-01', '2026-10-04'))).toBe('2026-10-04')
    expect(completionDate(makeTask({ status: 'Completed', completed_on: null, modified: dt('2026-10-06', '17:30:00') }))).toBe('2026-10-06')
    expect(completionDate(makeTask({ status: 'Working', completed_on: '2026-10-04' }))).toBeNull()
  })
})

describe('deadlines: daysLate', () => {
  it('Completed late = completed_on − due (calendar days)', () => {
    expect(daysLate(makeCompletedTask('2026-10-01', '2026-10-04'), TODAY)).toBe(3)
    expect(daysLate(makeCompletedTask('2026-09-28', '2026-10-01'), TODAY)).toBe(3) // month boundary
  })

  it('Completed early or on time is 0 (never negative); completionOffset keeps the sign', () => {
    const early = makeCompletedTask('2026-10-05', '2026-10-03')
    expect(daysLate(early, TODAY)).toBe(0)
    expect(completionOffset(early)).toBe(-2)
    const onTime = makeCompletedTask('2026-10-05', '2026-10-05')
    expect(daysLate(onTime, TODAY)).toBe(0)
    expect(completionOffset(onTime)).toBe(0)
    expect(completionOffset(makeCompletedTask('2026-10-01', '2026-10-04'))).toBe(3)
  })

  it('Open overdue = today − due; open but not yet due = 0', () => {
    expect(daysLate(makeTask({ exp_end_date: dt('2026-10-10') }), TODAY)).toBe(4)
    expect(daysLate(makeTask({ status: 'Working', exp_end_date: dt('2026-10-10') }), TODAY)).toBe(4)
    expect(daysLate(makeTask({ status: 'Overdue', exp_end_date: dt('2026-10-10') }), TODAY)).toBe(4)
    expect(daysLate(makeTask({ exp_end_date: dt(TODAY) }), TODAY)).toBe(0)
    expect(daysLate(makeTask({ exp_end_date: dt('2026-10-20') }), TODAY)).toBe(0)
  })

  it('is null without a due date, and for Cancelled tasks', () => {
    expect(daysLate(makeTask(), TODAY)).toBeNull()
    expect(daysLate(makeCompletedTask(null, '2026-10-04'), TODAY)).toBeNull()
    expect(daysLate(makeTask({ status: 'Cancelled', exp_end_date: dt('2026-10-01') }), TODAY)).toBeNull()
    expect(completionOffset(makeCompletedTask(null, '2026-10-04'))).toBeNull()
  })

  it('ignores the time part of the due date and uses `modified` when completed_on is missing', () => {
    expect(daysLate(makeCompletedTask('2026-10-01', '2026-10-04', { exp_end_date: dt('2026-10-01', '23:59:00') }), TODAY)).toBe(3)
    const noCompletedOn = makeTask({ status: 'Completed', exp_end_date: dt('2026-10-01'), completed_on: null, modified: dt('2026-10-06', '08:00:00') })
    expect(daysLate(noCompletedOn, TODAY)).toBe(5)
  })

  it('business-day variant excludes weekends', () => {
    // Fri 9 Oct → Mon 12 Oct: 3 calendar days, 1 working day
    const t = makeCompletedTask('2026-10-09', '2026-10-12')
    expect(daysLate(t, TODAY)).toBe(3)
    expect(daysLate(t, TODAY, { business: true })).toBe(1)
    expect(completionOffset(t, { business: true })).toBe(1)
    // open task due Fri 9 Oct, today Wed 14 Oct: 5 calendar, 3 working
    const open = makeTask({ exp_end_date: dt('2026-10-09') })
    expect(daysLate(open, TODAY)).toBe(5)
    expect(daysLate(open, TODAY, { business: true })).toBe(3)
  })
})

describe('deadlines: isOverdue / isDueToday', () => {
  it('overdue = non-closed with due strictly before today, regardless of the Overdue status', () => {
    expect(isOverdue(makeTask({ exp_end_date: dt('2026-10-13') }), TODAY)).toBe(true)
    expect(isOverdue(makeTask({ status: 'Working', exp_end_date: dt('2026-10-13') }), TODAY)).toBe(true)
    expect(isOverdue(makeTask({ exp_end_date: dt(TODAY, '08:00:00') }), TODAY)).toBe(false)
    expect(isOverdue(makeTask({ exp_end_date: dt('2026-10-15') }), TODAY)).toBe(false)
    expect(isOverdue(makeTask(), TODAY)).toBe(false)
    expect(isOverdue(makeCompletedTask('2026-10-01', '2026-10-04'), TODAY)).toBe(false)
    expect(isOverdue(makeTask({ status: 'Cancelled', exp_end_date: dt('2026-10-01') }), TODAY)).toBe(false)
  })

  it('isDueToday', () => {
    expect(isDueToday(makeTask({ exp_end_date: dt(TODAY, '17:00:00') }), TODAY)).toBe(true)
    expect(isDueToday(makeTask({ exp_end_date: dt('2026-10-15') }), TODAY)).toBe(false)
    expect(isDueToday(makeTask({ status: 'Completed', exp_end_date: dt(TODAY) }), TODAY)).toBe(false)
  })
})

describe('deadlines: originalDue / extensions from Version entries', () => {
  const task = makeTask({ name: 'T', exp_end_date: dt('2026-10-08') })
  // moved later twice, then earlier once
  const versions = [
    makeDueMoveVersion('T', dt('2026-10-01'), dt('2026-10-05'), dt('2026-09-20', '11:00:00')),
    makeDueMoveVersion('T', dt('2026-10-05'), dt('2026-10-10'), dt('2026-09-28', '11:00:00'), USERS.admin),
    makeDueMoveVersion('T', dt('2026-10-10'), dt('2026-10-08'), dt('2026-10-02', '11:00:00')),
  ]

  it('lists every move chronologically with signed day deltas', () => {
    const ext = extensions(task, versions, undefined)
    expect(ext).toHaveLength(3)
    expect(ext.map((e) => [e.from, e.to, e.days])).toEqual([
      ['2026-10-01', '2026-10-05', 4],
      ['2026-10-05', '2026-10-10', 5],
      ['2026-10-10', '2026-10-08', -2],
    ])
    expect(ext.map((e) => e.by)).toEqual([USERS.pm, USERS.admin, USERS.pm])
    expect(ext.every((e) => e.source === 'version' && e.reason === null)).toBe(true)
    expect(ext.map((e) => e.date)).toEqual([dt('2026-09-20', '11:00:00'), dt('2026-09-28', '11:00:00'), dt('2026-10-02', '11:00:00')])
  })

  it('originalDue is the old value of the first move', () => {
    expect(originalDue(task, versions, undefined)).toBe('2026-10-01')
  })

  it('extendedDays sums only the positive deltas; extensionCount counts only pushes; moveCount counts all', () => {
    const ext = extensions(task, versions, undefined)
    expect(extendedDays(ext)).toBe(9)
    expect(extensionCount(ext)).toBe(2)
    expect(moveCount(ext)).toBe(3)
  })

  it('lateVsOriginal measures against the original due, daysLate against the current one', () => {
    expect(daysLate(task, TODAY)).toBe(6) // 14 − 8
    expect(lateVsOriginal(task, versions, undefined, TODAY)).toBe(13) // 14 − 1
    const done = makeCompletedTask('2026-10-08', '2026-10-09', { name: 'T' })
    expect(daysLate(done, TODAY)).toBe(1)
    expect(lateVsOriginal(done, versions, undefined, TODAY)).toBe(8)
    const early = makeCompletedTask('2026-10-08', '2026-09-30', { name: 'T' })
    expect(lateVsOriginal(early, versions, undefined, TODAY)).toBe(0)
    expect(lateVsOriginal(makeTask({ name: 'T', status: 'Cancelled', exp_end_date: dt('2026-10-08') }), versions, undefined, TODAY)).toBeNull()
    expect(lateVsOriginal(makeTask({ name: 'N' }), undefined, undefined, TODAY)).toBeNull()
  })

  it('sorts Version entries by creation when they arrive out of order', () => {
    const shuffled = [versions[2]!, versions[0]!, versions[1]!]
    expect(extensions(task, shuffled, undefined).map((e) => e.days)).toEqual([4, 5, -2])
    expect(originalDue(task, shuffled, undefined)).toBe('2026-10-01')
  })

  it('parses display-formatted Version values (dd-mm-yyyy, ARCHITECTURE §14.8)', () => {
    const display = [
      makeDueMoveVersion('T', '01-10-2026', '05-10-2026 00:00:00', dt('2026-09-20', '11:00:00')),
      makeDueMoveVersion('T', '05-10-2026 00:00:00', '10-10-2026', dt('2026-09-28', '11:00:00')),
    ]
    const ext = extensions(task, display, undefined)
    expect(ext.map((e) => [e.from, e.to, e.days])).toEqual([
      ['2026-10-01', '2026-10-05', 4],
      ['2026-10-05', '2026-10-10', 5],
    ])
    expect(originalDue(task, display, undefined)).toBe('2026-10-01')
  })

  it('ignores other field changes and moves that do not change the day', () => {
    const noise = [
      makeVersion('T', [['status', 'Open', 'Working'], ['progress', 0, 50]], { creation: dt('2026-09-21') }),
      makeDueMoveVersion('T', dt('2026-10-01', '09:00:00'), dt('2026-10-01', '17:00:00'), dt('2026-09-22')), // time only
      makeVersion('T', [['subject', 'a', 'b'], ['exp_end_date', dt('2026-10-01'), dt('2026-10-03')]], { creation: dt('2026-09-23') }),
    ]
    const ext = extensions(task, noise, undefined)
    expect(ext).toHaveLength(1)
    expect(ext[0]).toMatchObject({ from: '2026-10-01', to: '2026-10-03', days: 2 })
  })

  it('handles the first setting of a date (null → date) and a removal (date → null)', () => {
    const set = [makeDueMoveVersion('T', null, dt('2026-10-05'), dt('2026-09-20'))]
    const ext = extensions(task, set, undefined)
    expect(ext[0]).toMatchObject({ from: null, to: '2026-10-05', days: 0 })
    expect(extensionCount(ext)).toBe(0)
    expect(originalDue(task, set, undefined)).toBe('2026-10-05')

    const removed = [makeDueMoveVersion('T', dt('2026-10-05'), '', dt('2026-09-20'))]
    expect(extensions(task, removed, undefined)[0]).toMatchObject({ from: '2026-10-05', to: null, days: 0 })
  })

  it('falls back to the current due date (or null) when nothing ever moved', () => {
    expect(originalDue(task, [], [])).toBe('2026-10-08')
    expect(originalDue(task, undefined, undefined)).toBe('2026-10-08')
    expect(originalDue(makeTask({ name: 'N' }), undefined, undefined)).toBeNull()
    expect(extensions(task, undefined, undefined)).toEqual([])
  })
})

describe('deadlines: extensions from "Due date moved" comments (no Versions)', () => {
  const task = makeTask({ name: 'T', exp_end_date: dt('2026-10-10') })
  const comments = [
    makeComment('T', dueMovedComment(dt('2026-10-01'), dt('2026-10-05'), pm, 'Supplier lead time'), { creation: dt('2026-09-20', '11:00:00') }),
    makeComment('T', dueMovedComment(dt('2026-10-05'), dt('2026-10-10'), admin, 'Welding shop overloaded'), {
      creation: dt('2026-09-28', '11:00:00'),
      comment_email: USERS.admin,
    }),
    makeComment('T', '<p>Unrelated remark about the due date</p>', { creation: dt('2026-09-29') }),
    makeComment('T', dueMovedComment(dt('2026-10-10'), dt('2026-10-20'), pm, 'ignored: not a Comment'), { creation: dt('2026-09-30'), comment_type: 'Info' }),
  ]

  it('reads from/to/by/reason out of the comments', () => {
    const ext = extensions(task, undefined, comments)
    expect(ext).toHaveLength(2)
    expect(ext[0]).toEqual({
      date: dt('2026-09-20', '11:00:00'),
      by: USERS.pm,
      from: '2026-10-01',
      to: '2026-10-05',
      days: 4,
      reason: 'Supplier lead time',
      source: 'comment',
    })
    expect(ext[1]).toMatchObject({ by: USERS.admin, from: '2026-10-05', to: '2026-10-10', days: 5, reason: 'Welding shop overloaded' })
  })

  it('derives originalDue, extendedDays, extensionCount and lateVsOriginal from comments alone', () => {
    const ext = extensions(task, [], comments)
    expect(originalDue(task, [], comments)).toBe('2026-10-01')
    expect(extendedDays(ext)).toBe(9)
    expect(extensionCount(ext)).toBe(2)
    expect(lateVsOriginal(task, [], comments, TODAY)).toBe(13)
    expect(daysLate(task, TODAY)).toBe(4)
  })

  it('merges Versions with their matching comments (reason filled in, no duplicates) and keeps unmatched comment-only moves', () => {
    const versions = [
      makeDueMoveVersion('T', dt('2026-10-01'), dt('2026-10-05'), dt('2026-09-20', '11:00:05')),
      makeDueMoveVersion('T', dt('2026-10-05'), dt('2026-10-10'), dt('2026-09-28', '11:00:05'), USERS.admin),
    ]
    const beforeTracking = makeComment('T', dueMovedComment(dt('2026-09-25'), dt('2026-10-01'), pm, 'Before change tracking was on'), {
      creation: dt('2026-09-10', '10:00:00'),
    })
    const ext = extensions(task, versions, [...comments, beforeTracking])
    expect(ext).toHaveLength(3)
    expect(ext.map((e) => e.source)).toEqual(['comment', 'version', 'version'])
    expect(ext.map((e) => e.reason)).toEqual(['Before change tracking was on', 'Supplier lead time', 'Welding shop overloaded'])
    expect(originalDue(task, versions, [...comments, beforeTracking])).toBe('2026-09-25')
    expect(extendedDays(ext)).toBe(15)
  })
})

describe('deadlines: responsiblePeople', () => {
  it('unions current assignees, completed_by, the completion comment mentions and the ToDo history, in order, de-duplicated', () => {
    const task = makeTask({ name: 'T', assignees: [USERS.arun], completed_by: USERS.priya })
    const comments = [
      makeComment('T', `<p>${mentionHtml(vijay)} please take a look</p>`), // a plain mention is NOT responsibility
      makeComment('T', completionComment([sneha, arun], '2026-10-10', 0)),
    ]
    expect(responsiblePeople(task, comments, [USERS.pm, USERS.arun])).toEqual([USERS.arun, USERS.priya, USERS.sneha, USERS.pm])
  })

  it('works with partial inputs', () => {
    expect(responsiblePeople(makeTask({ assignees: [USERS.arun, USERS.arun] }), undefined)).toEqual([USERS.arun])
    expect(responsiblePeople(makeTask(), undefined, undefined)).toEqual([])
    expect(responsiblePeople(makeTask({ completed_by: USERS.priya }), [])).toEqual([USERS.priya])
  })

  it('ignores completion comments that are not of type Comment', () => {
    const c = makeComment('T', completionComment([sneha], '2026-10-10', 0), { comment_type: 'Info' })
    expect(responsiblePeople(makeTask({ name: 'T' }), [c])).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// A small project fixture shared by personStats / projectStats / taskLateness
// ---------------------------------------------------------------------------

const P1 = makeProject({
  name: 'PROJ-0001',
  project_name: 'Grinder line',
  expected_start_date: '2026-09-01',
  expected_end_date: '2026-10-10',
})
const T1 = makeCompletedTask('2026-10-01', '2026-10-04', { name: 'T1', project: P1.name, completed_by: USERS.arun, creation: dt('2026-09-01', '09:00:00') })
const T2 = makeCompletedTask('2026-10-05', '2026-10-03', { name: 'T2', project: P1.name, completed_by: USERS.priya, creation: dt('2026-09-02', '09:00:00') })
const T3 = makeTask({ name: 'T3', project: P1.name, exp_end_date: dt('2026-10-10'), assignees: [USERS.arun], creation: dt('2026-09-10', '09:00:00') })
const T4 = makeTask({
  name: 'T4',
  project: P1.name,
  status: 'Working',
  exp_end_date: dt('2026-10-20'),
  assignees: [USERS.arun, USERS.priya],
  creation: dt('2026-09-15', '09:00:00'),
  expected_time: 10,
})
const T5 = makeTask({ name: 'T5', project: P1.name, assignees: [USERS.priya], creation: dt('2026-09-16', '09:00:00'), expected_time: 2.5 })
const T6 = makeTask({ name: 'T6', project: P1.name, status: 'Cancelled', exp_end_date: dt('2026-10-01'), creation: dt('2026-09-17', '09:00:00') })
const T7 = makeCompletedTask('2026-10-12', '2026-10-12', { name: 'T7', project: P1.name, completed_by: USERS.arun, creation: dt('2026-09-20', '09:00:00') })
// another project: 29 days late, completed by arun
const X1 = makeCompletedTask('2026-09-01', '2026-09-30', { name: 'X1', project: 'PROJ-0002', completed_by: USERS.arun, creation: dt('2026-08-20', '09:00:00') })
const P1_TASKS = [T1, T2, T3, T4, T5, T6, T7]
const ALL_TASKS = [...P1_TASKS, X1]

const ctx: LatenessContext = { today: TODAY }

describe('deadlines: personStats', () => {
  it('counts assigned / completed / onTime / late / lateDays / maxLate / avgLate / open / openOverdue / onTimeRate', () => {
    const s = personStats(USERS.arun, P1_TASKS, ctx)
    expect(s).toMatchObject({
      user: USERS.arun,
      assigned: 4, // T1 (completed_by), T3, T4, T7
      open: 2,
      completed: 2,
      onTime: 1,
      late: 1,
      lateDays: 3,
      maxLate: 3,
      avgLate: 3,
      openOverdue: 1,
      hoursLogged: 0,
      onTimeRate: 0.5,
      lateTasks: ['T1'],
      overdueTasks: ['T3'],
    })
  })

  it('a person with no late work has onTimeRate 1 and zero lateness', () => {
    expect(personStats(USERS.priya, P1_TASKS, ctx)).toMatchObject({
      assigned: 3, // T2, T4, T5
      open: 2,
      completed: 1,
      onTime: 1,
      late: 0,
      lateDays: 0,
      maxLate: 0,
      avgLate: 0,
      openOverdue: 0,
      onTimeRate: 1,
      lateTasks: [],
      overdueTasks: [],
    })
  })

  it('a person with nothing completed has onTimeRate null', () => {
    expect(personStats(USERS.vijay, P1_TASKS, ctx)).toMatchObject({ assigned: 0, completed: 0, onTimeRate: null, avgLate: 0 })
  })

  it('aggregates lateDays / maxLate / avgLate across projects', () => {
    const s = personStats(USERS.arun, ALL_TASKS, ctx)
    expect(s).toMatchObject({ assigned: 5, completed: 3, late: 2, onTime: 1, lateDays: 32, maxLate: 29, avgLate: 16, lateTasks: ['T1', 'X1'] })
    expect(s.onTimeRate).toBeCloseTo(1 / 3, 10)
  })

  it('rounds avgLate to one decimal', () => {
    const a = makeCompletedTask('2026-10-01', '2026-10-04', { completed_by: USERS.sneha }) // 3
    const b = makeCompletedTask('2026-10-01', '2026-10-05', { completed_by: USERS.sneha }) // 4
    expect(personStats(USERS.sneha, [a, b], ctx).avgLate).toBe(3.5)
  })

  it('credits a Completed task to the people named in the completion comment (assignees were cleared)', () => {
    const t = makeCompletedTask('2026-10-01', '2026-10-06', { name: 'C', completed_by: null })
    const comments = { C: [makeComment('C', completionComment([sneha, vijay], '2026-10-06', 5))] }
    const s = personStats(USERS.sneha, [t], { ...ctx, comments })
    expect(s).toMatchObject({ assigned: 1, completed: 1, late: 1, lateDays: 5 })
    expect(personStats(USERS.vijay, [t], { ...ctx, comments }).late).toBe(1)
    expect(personStats(USERS.sneha, [t], ctx).assigned).toBe(0) // without the comments nobody is credited
  })

  it('uses the ToDo assignment history when provided', () => {
    const s = personStats(USERS.vijay, [T3], { ...ctx, assignmentHistory: { T3: [USERS.vijay] } })
    expect(s).toMatchObject({ assigned: 1, open: 1, openOverdue: 1 })
  })

  it('sums hoursLogged for the user, within the window when one is set', () => {
    const timeEntries = [
      makeTimeEntry({ user: USERS.arun, hours: 2.5, date: '2026-10-12' }),
      makeTimeEntry({ user: USERS.arun, hours: 1.25, date: '2026-10-13' }),
      makeTimeEntry({ user: USERS.arun, hours: 8, date: '2026-09-01' }),
      makeTimeEntry({ user: USERS.priya, hours: 4, date: '2026-10-13' }),
    ]
    expect(personStats(USERS.arun, P1_TASKS, { ...ctx, timeEntries }).hoursLogged).toBe(11.75)
    expect(personStats(USERS.arun, P1_TASKS, { ...ctx, timeEntries, from: '2026-10-01', to: TODAY }).hoursLogged).toBe(3.75)
  })

  it('only counts completions inside the reporting window; open work is unaffected', () => {
    const s = personStats(USERS.arun, P1_TASKS, { ...ctx, from: '2026-10-05', to: TODAY })
    expect(s).toMatchObject({ completed: 1, onTime: 1, late: 0, lateDays: 0, open: 2, openOverdue: 1, onTimeRate: 1 })
  })

  it('business-day variant', () => {
    const t = makeCompletedTask('2026-10-09', '2026-10-12', { completed_by: USERS.sneha }) // Fri → Mon
    expect(personStats(USERS.sneha, [t], ctx).lateDays).toBe(3)
    expect(personStats(USERS.sneha, [t], { ...ctx, business: true }).lateDays).toBe(1)
  })
})

describe('deadlines: projectStats', () => {
  it('only looks at the project’s own tasks and counts them by status', () => {
    const s = projectStats(P1, ALL_TASKS, ctx)
    expect(s.project).toBe('PROJ-0001')
    expect(s.total).toBe(7)
    expect(s.byStatus).toEqual({ Open: 2, Working: 1, 'Pending Review': 0, Overdue: 0, Completed: 3, Cancelled: 1 })
    expect(s).toMatchObject({ completed: 3, cancelled: 1, open: 3, overdue: 1 })
  })

  it('plannedDays = expected_end − expected_start; actualDays = max(completed_on) − min(creation); extensionDays = actualEnd − expected_end', () => {
    const s = projectStats(P1, ALL_TASKS, ctx)
    expect(s.plannedDays).toBe(39)
    expect(s.actualStart).toBe('2026-09-01')
    expect(s.actualEnd).toBe('2026-10-12')
    expect(s.actualDays).toBe(41)
    expect(s.extensionDays).toBe(2)
  })

  it('prefers act_start_date over creation for the actual start, and has no extension when finished early', () => {
    const early = makeTask({ ...T3, act_start_date: '2026-08-25' })
    const s = projectStats({ ...P1, expected_end_date: '2026-11-01' }, [early, T1, T7], ctx)
    expect(s.actualStart).toBe('2026-08-25')
    expect(s.extensionDays).toBe(0)
    expect(s.actualDays).toBe(48) // 25 Aug → 12 Oct
  })

  it('planned/actual days are null without both dates', () => {
    const s = projectStats(makeProject({ name: 'PROJ-0001', expected_start_date: null }), [T3], ctx)
    expect(s.plannedDays).toBeNull()
    expect(s.actualEnd).toBeNull()
    expect(s.actualDays).toBeNull()
    expect(s.extensionDays).toBe(0)
  })

  it('lists late tasks (completed late or open past due) with the total late days', () => {
    const s = projectStats(P1, ALL_TASKS, ctx)
    expect(s.lateTasks.map((l) => [l.name, l.daysLate])).toEqual([
      ['T1', 3],
      ['T3', 4],
    ])
    expect(s.lateCount).toBe(2)
    expect(s.totalLateDays).toBe(7)
  })

  it('onTimeRate over completed tasks with a due date; percentComplete counts closed tasks', () => {
    const s = projectStats(P1, ALL_TASKS, ctx)
    expect(s.onTimeRate).toBeCloseTo(2 / 3, 10)
    expect(s.percentComplete).toBe(57.14)
    expect(projectStats(P1, [], ctx)).toMatchObject({ total: 0, percentComplete: 0, onTimeRate: null })
  })

  it('sums estimates, logged hours (by project or by task), comments and meetings', () => {
    const timeEntries = [
      makeTimeEntry({ project: P1.name, task: null, hours: 2 }),
      makeTimeEntry({ project: null, task: 'T4', hours: 1.5 }),
      makeTimeEntry({ project: 'PROJ-0002', task: 'X1', hours: 8 }),
    ]
    const comments = {
      T4: [makeComment('T4', '<p>a</p>'), makeComment('T4', '<p>b</p>', { comment_type: 'Info' })],
      X1: [makeComment('X1', '<p>other project</p>')],
    }
    const meetings = [
      makeMeeting({ project: P1.name }),
      makeMeeting({ project: null }), // company-wide stand-up counts for every project
      makeMeeting({ project: 'PROJ-0002' }),
    ]
    const s = projectStats(P1, ALL_TASKS, { ...ctx, timeEntries, comments, meetings })
    expect(s.estimatedHours).toBe(12.5)
    expect(s.hoursLogged).toBe(3.5)
    expect(s.commentCount).toBe(1)
    expect(s.meetingCount).toBe(2)
  })

  it('totals deadline moves across the project', () => {
    const versions = {
      T1: [makeDueMoveVersion('T1', dt('2026-09-25'), dt('2026-10-01'), dt('2026-09-20'))],
      T7: [makeDueMoveVersion('T7', dt('2026-10-15'), dt('2026-10-12'), dt('2026-10-01'))], // earlier: not an extension
    }
    const s = projectStats(P1, ALL_TASKS, { ...ctx, versions })
    expect(s.dueMoves).toBe(1)
    expect(s.extendedDays).toBe(6)
  })

  it('business-day variant for planned/actual days', () => {
    const s = projectStats(P1, ALL_TASKS, { ...ctx, business: true })
    expect(s.plannedDays).toBe(29)
    expect(s.actualDays).toBe(29)
    expect(s.plannedDays!).toBeLessThan(projectStats(P1, ALL_TASKS, ctx).plannedDays!)
  })
})

describe('deadlines: taskLateness summary', () => {
  it('bundles everything for one task', () => {
    const versions = { T1: [makeDueMoveVersion('T1', dt('2026-09-25'), dt('2026-10-01'), dt('2026-09-20', '11:00:00'))] }
    const comments = { T1: [makeComment('T1', completionComment([arun], '2026-10-04', 3))] }
    const l = taskLateness(T1, { ...ctx, versions, comments })
    expect(l).toMatchObject({
      name: 'T1',
      project: 'PROJ-0001',
      status: 'Completed',
      due: '2026-10-01',
      originalDue: '2026-09-25',
      completedOn: '2026-10-04',
      daysLate: 3,
      lateVsOriginal: 9,
      extensionCount: 1,
      extendedDays: 6,
      responsible: [USERS.arun],
    })
    expect(l.extensions).toHaveLength(1)
  })
})

describe('deadlines: burndownSeries', () => {
  const tasks = [
    makeCompletedTask('2026-09-10', '2026-09-10', { creation: dt('2026-08-20') }),
    makeCompletedTask('2026-09-20', '2026-09-20', { creation: dt('2026-08-22') }),
    makeTask({ status: 'Cancelled', creation: dt('2026-08-25'), modified: dt('2026-09-15', '12:00:00') }),
    makeTask({ creation: dt('2026-08-28') }),
    makeTask({ creation: dt('2026-09-25', '10:00:00') }), // appears mid-window
    makeTask({ creation: dt('2026-11-01') }), // after the window: never counted
  ]
  const series = burndownSeries(tasks, '2026-09-01', '2026-09-30')

  it('has one point per day, inclusive', () => {
    expect(series).toHaveLength(30)
    expect(series[0]!.date).toBe('2026-09-01')
    expect(series[29]!.date).toBe('2026-09-30')
  })

  it('counts created / completed (incl. cancelled) on or before each day', () => {
    const at = (d: string) => series.find((p) => p.date === d)!
    expect(at('2026-09-01')).toMatchObject({ total: 4, completed: 0, remaining: 4 })
    expect(at('2026-09-09')).toMatchObject({ total: 4, completed: 0 })
    expect(at('2026-09-10')).toMatchObject({ total: 4, completed: 1, remaining: 3 })
    expect(at('2026-09-15')).toMatchObject({ completed: 2 })
    expect(at('2026-09-20')).toMatchObject({ completed: 3, remaining: 1 })
    expect(at('2026-09-25')).toMatchObject({ total: 5, completed: 3, remaining: 2 })
    expect(at('2026-09-30')).toMatchObject({ total: 5, completed: 3, remaining: 2 })
  })

  it('is monotonic: total and completed never decrease, remaining = total − completed', () => {
    for (let i = 1; i < series.length; i++) {
      expect(series[i]!.total).toBeGreaterThanOrEqual(series[i - 1]!.total)
      expect(series[i]!.completed).toBeGreaterThanOrEqual(series[i - 1]!.completed)
    }
    for (const p of series) expect(p.remaining).toBe(p.total - p.completed)
  })

  it('draws the ideal line from the first day’s remaining down to 0, never increasing', () => {
    expect(series[0]!.ideal).toBe(4)
    expect(series[29]!.ideal).toBe(0)
    for (let i = 1; i < series.length; i++) expect(series[i]!.ideal).toBeLessThanOrEqual(series[i - 1]!.ideal)
  })

  it('returns [] for an empty or inverted range and copes with a single day', () => {
    expect(burndownSeries(tasks, '2026-09-30', '2026-09-01')).toEqual([])
    expect(burndownSeries(tasks, 'bad', '2026-09-01')).toEqual([])
    const one = burndownSeries(tasks, '2026-09-01', '2026-09-01')
    expect(one).toHaveLength(1)
    expect(one[0]!.ideal).toBe(4)
  })
})
