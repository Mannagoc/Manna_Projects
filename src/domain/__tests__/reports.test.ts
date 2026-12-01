import { describe, expect, it } from 'vitest'
import {
  buildDashboardKpis,
  buildLatenessLedger,
  buildPeopleReport,
  buildProjectReport,
  countComments,
  hoursByUser,
  ledgerToRows,
} from '@/domain/reports'
import type { LatenessContext } from '@/domain/deadlines'
import { TASK_STATUSES } from '@/domain/constants'
import { completionComment, dueMovedComment, meetingNoteComment } from '@/domain/comments'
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
  makeUser,
} from '@/test/fixtures'

const pm = { name: USERS.pm, full_name: FULL_NAMES[USERS.pm]! }
const priya = { name: USERS.priya, full_name: FULL_NAMES[USERS.priya]! }

// ---------------------------------------------------------------------------
// Fixture: two projects, nine tasks, versions + comments, time, meetings
// ---------------------------------------------------------------------------

const P1 = makeProject({
  name: 'PROJ-0001',
  project_name: 'Grinder line',
  expected_start_date: '2026-09-01',
  expected_end_date: '2026-10-10',
  users: [
    { user: USERS.pm, full_name: 'Melvin Mathew', email: USERS.pm, image: null },
    { user: USERS.arun, full_name: 'Arun Krishnan', email: USERS.arun, image: null },
  ],
})
const P2 = makeProject({ name: 'PROJ-0002', project_name: 'Autoclave' })

const T1 = makeCompletedTask('2026-10-01', '2026-10-04', { name: 'T1', subject: 'Procure bearings', project: P1.name, completed_by: USERS.arun, creation: dt('2026-09-01', '09:00:00'), expected_time: 8 })
const T2 = makeCompletedTask('2026-10-05', '2026-10-03', { name: 'T2', subject: 'Design review', project: P1.name, completed_by: USERS.priya, creation: dt('2026-09-02', '09:00:00'), expected_time: 4 })
const T3 = makeTask({ name: 'T3', subject: 'Dust extraction', project: P1.name, exp_end_date: dt('2026-10-10'), assignees: [USERS.arun], creation: dt('2026-09-10', '09:00:00'), expected_time: 6 })
const T4 = makeTask({ name: 'T4', subject: 'Install rotor', project: P1.name, status: 'Working', exp_end_date: dt('2026-10-20'), assignees: [USERS.arun, USERS.priya], creation: dt('2026-09-15', '09:00:00'), expected_time: 10 })
const T5 = makeTask({ name: 'T5', subject: 'Noise report', project: P1.name, assignees: [USERS.priya], creation: dt('2026-09-16', '09:00:00'), expected_time: 2 })
const T6 = makeTask({ name: 'T6', subject: 'Second-hand motor', project: P1.name, status: 'Cancelled', exp_end_date: dt('2026-10-01'), creation: dt('2026-09-17', '09:00:00') })
const T7 = makeCompletedTask('2026-10-12', '2026-10-12', { name: 'T7', subject: 'Paint frame', project: P1.name, completed_by: USERS.arun, creation: dt('2026-09-20', '09:00:00') })
const T8 = makeCompletedTask('2026-09-01', '2026-09-30', { name: 'T8', subject: 'Shell inspection', project: P2.name, completed_by: USERS.sneha, creation: dt('2026-08-20', '09:00:00') })
const T9 = makeTask({ name: 'T9', subject: 'Gasket order', project: P2.name, exp_end_date: dt('2026-10-30'), assignees: [USERS.sneha], creation: dt('2026-09-25', '09:00:00'), expected_time: 3 })
const T10 = makeTask({ name: 'T10', subject: 'Valve test', project: P2.name, exp_end_date: dt('2026-10-16'), assignees: [USERS.vijay], creation: dt('2026-10-01', '09:00:00'), expected_time: 4 })
const ALL = [T1, T2, T3, T4, T5, T6, T7, T8, T9, T10]

const versions = {
  T1: [makeDueMoveVersion('T1', dt('2026-09-25'), dt('2026-10-01'), dt('2026-09-20', '11:00:00'))],
  T7: [makeDueMoveVersion('T7', dt('2026-10-15'), dt('2026-10-12'), dt('2026-10-01', '11:00:00'))],
  T9: [makeDueMoveVersion('T9', dt('2026-10-20'), dt('2026-10-30'), dt('2026-10-05', '11:00:00'))],
}
const comments = {
  T1: [
    makeComment('T1', dueMovedComment(dt('2026-09-25'), dt('2026-10-01'), pm, 'Supplier delay'), { creation: dt('2026-09-20', '11:00:00') }),
    makeComment('T1', completionComment([{ name: USERS.arun, full_name: 'Arun Krishnan' }], '2026-10-04', 3), { creation: dt('2026-10-04', '17:30:00') }),
  ],
  T2: [makeComment('T2', completionComment([priya], '2026-10-03', 0), { creation: dt('2026-10-03', '17:30:00') })],
  T4: [
    makeComment('T4', meetingNoteComment('2026-10-13', 'Half done'), { creation: dt('2026-10-13', '09:45:00') }),
    makeComment('T4', '<p>Plain remark</p>', { creation: dt('2026-10-12', '09:00:00'), comment_email: USERS.arun }),
  ],
  T9: [makeComment('T9', dueMovedComment(dt('2026-10-20'), dt('2026-10-30'), pm, 'Vendor'), { creation: dt('2026-10-05', '11:00:00') })],
}
const timeEntries = [
  makeTimeEntry({ user: USERS.arun, hours: 2.5, date: '2026-10-12', task: 'T4', project: P1.name }),
  makeTimeEntry({ user: USERS.arun, hours: 1.5, date: '2026-10-13', task: null, project: P1.name }),
  makeTimeEntry({ user: USERS.priya, hours: 3, date: '2026-10-13', task: 'T2', project: null }),
  makeTimeEntry({ user: USERS.sneha, hours: 4, date: '2026-09-29', task: 'T8', project: P2.name }),
  makeTimeEntry({ user: USERS.vijay, hours: 2, date: '2026-10-14', task: null, project: P1.name }),
]
const meetings = [
  makeMeeting({ name: 'M1', subject: 'Grinder review', project: P1.name, starts_on: dt('2026-10-13', '11:00:00') }),
  makeMeeting({ name: 'M2', subject: 'Daily work meeting', project: null, starts_on: dt('2026-10-14', '09:30:00') }),
  makeMeeting({ name: 'M3', subject: 'Autoclave review', project: P2.name, starts_on: dt('2026-10-12', '11:00:00') }),
]
const ctx: LatenessContext = { today: TODAY, versions, comments, timeEntries, meetings }
const users = [makeUser(USERS.pm), makeUser(USERS.arun), makeUser(USERS.priya), makeUser(USERS.sneha), makeUser(USERS.vijay)]

describe('reports: buildProjectReport', () => {
  const report = buildProjectReport(P1, ALL, ctx)

  it('carries the project, its status label and the day basis', () => {
    expect(report.project).toBe(P1)
    expect(report.statusLabel).toBe('Active')
    expect(report.generatedAt).toBe(TODAY)
    expect(report.dayBasis).toBe('calendar')
    expect(buildProjectReport(P1, ALL, { ...ctx, business: true }).dayBasis).toBe('business')
  })

  it('reports planned days, actual days and extension days', () => {
    expect(report.stats).toMatchObject({
      plannedDays: 39, // 1 Sep → 10 Oct
      actualStart: '2026-09-01',
      actualEnd: '2026-10-12',
      actualDays: 41,
      extensionDays: 2, // finished 2 days after the planned end
      total: 7,
      completed: 3,
      cancelled: 1,
      open: 3,
      overdue: 1,
      lateCount: 2,
      totalLateDays: 7,
      dueMoves: 1,
      extendedDays: 6,
      estimatedHours: 30,
      hoursLogged: 9, // 2.5 + 1.5 + 3 (task T2) + 2
      commentCount: 5,
      meetingCount: 2, // M1 + the company-wide M2
    })
  })

  it('lists every task late-first, then by due date, with their lateness', () => {
    expect(report.tasks.map((t) => [t.name, t.daysLate])).toEqual([
      ['T3', 4],
      ['T1', 3],
      ['T2', 0],
      ['T7', 0],
      ['T4', 0],
      ['T6', null],
      ['T5', null],
    ])
    expect(report.lateTasks.map((t) => t.name)).toEqual(['T3', 'T1'])
    const t1 = report.tasks.find((t) => t.name === 'T1')!
    expect(t1).toMatchObject({ originalDue: '2026-09-25', lateVsOriginal: 9, extensionCount: 1, extendedDays: 6, responsible: [USERS.arun] })
  })

  it('flattens every deadline move chronologically with the task it belongs to', () => {
    expect(report.extensions.map((e) => [e.task, e.days, e.reason])).toEqual([
      ['T1', 6, 'Supplier delay'],
      ['T7', -3, null],
    ])
    expect(report.extensions[0]!.subject).toBe('Procure bearings')
  })

  it('builds people rows for members and everyone responsible, worst offender first', () => {
    expect(report.people.map((p) => p.user)).toEqual([USERS.arun, USERS.pm, USERS.priya])
    expect(report.people[0]).toMatchObject({ assigned: 4, completed: 2, late: 1, lateDays: 3, onTime: 1, openOverdue: 1, hoursLogged: 4 })
    expect(report.people[1]).toMatchObject({ user: USERS.pm, assigned: 0, completed: 0 })
    expect(report.people[2]).toMatchObject({ user: USERS.priya, assigned: 3, completed: 1, onTime: 1, late: 0 })
  })

  it('sums hours per user within the project (by project or by task), most first', () => {
    expect(report.hoursByUser).toEqual([
      { user: USERS.arun, hours: 4 },
      { user: USERS.priya, hours: 3 },
      { user: USERS.vijay, hours: 2 },
    ])
  })

  it('slices tasks by status in canonical order', () => {
    expect(report.byStatus.map((s) => s.status)).toEqual(TASK_STATUSES.map((s) => s.value))
    expect(report.byStatus.map((s) => s.count)).toEqual([2, 1, 0, 0, 3, 1])
    expect(report.byStatus[0]).toMatchObject({ label: 'To Do', color: '#87909e' })
  })

  it('includes the project’s meetings plus company-wide ones, chronologically, and the meeting notes', () => {
    expect(report.meetings.map((m) => m.name)).toEqual(['M1', 'M2'])
    expect(report.meetingNotes).toEqual([{ date: '2026-10-13', task: 'T4', subject: 'Install rotor', note: 'Half done', by: USERS.pm }])
  })

  it('builds a sorted timeline of planned/actual dates, meetings, moves and completions', () => {
    const dates = report.timeline.map((e) => e.date)
    expect([...dates].sort((a, b) => a.localeCompare(b))).toEqual(dates)
    expect(report.timeline.filter((e) => e.kind === 'planned_start')).toEqual([{ date: '2026-09-01', label: 'Planned start', kind: 'planned_start' }])
    expect(report.timeline.filter((e) => e.kind === 'planned_end').map((e) => e.date)).toEqual(['2026-10-10'])
    expect(report.timeline.filter((e) => e.kind === 'actual_start').map((e) => e.date)).toEqual(['2026-09-01'])
    expect(report.timeline.filter((e) => e.kind === 'actual_end').map((e) => e.date)).toEqual(['2026-10-12'])
    expect(report.timeline.filter((e) => e.kind === 'meeting').map((e) => e.ref)).toEqual(['M1', 'M2'])
    expect(report.timeline.filter((e) => e.kind === 'due_moved').map((e) => e.ref)).toEqual(['T1', 'T7'])
    expect(report.timeline.filter((e) => e.kind === 'task_completed').map((e) => e.ref).sort()).toEqual(['T1', 'T2', 'T7'])
  })

  it('ignores tasks of other projects entirely', () => {
    const other = buildProjectReport(P2, ALL, ctx)
    expect(other.stats.total).toBe(3)
    expect(other.lateTasks.map((t) => t.name)).toEqual(['T8'])
    expect(other.hoursByUser).toEqual([{ user: USERS.sneha, hours: 4 }])
    expect(other.meetings.map((m) => m.name)).toEqual(['M3', 'M2'])
    expect(other.stats.plannedDays).toBeNull()
  })
})

describe('reports: buildPeopleReport', () => {
  const report = buildPeopleReport(users, ALL, ctx)

  it('has a row for everyone with work or hours, worst lateness first', () => {
    expect(report.rows.map((r) => r.user)).toEqual([USERS.sneha, USERS.arun, USERS.priya, USERS.vijay])
    expect(report.rows.find((r) => r.user === USERS.pm)).toBeUndefined()
  })

  it('rows carry the display name and the open workload in estimate hours', () => {
    const arun = report.rows.find((r) => r.user === USERS.arun)!
    expect(arun).toMatchObject({ full_name: 'Arun Krishnan', assigned: 4, completed: 2, late: 1, lateDays: 3, openOverdue: 1, hoursLogged: 4, openHours: 16 })
    const priya = report.rows.find((r) => r.user === USERS.priya)!
    expect(priya).toMatchObject({ full_name: 'Priya Nair', openHours: 12, completed: 1, onTime: 1, onTimeRate: 1 })
    const sneha = report.rows.find((r) => r.user === USERS.sneha)!
    expect(sneha).toMatchObject({ assigned: 2, late: 1, lateDays: 29, maxLate: 29, openHours: 3, hoursLogged: 4 })
    const vijay = report.rows.find((r) => r.user === USERS.vijay)!
    expect(vijay).toMatchObject({ assigned: 1, completed: 0, onTimeRate: null, hoursLogged: 2, openHours: 4 })
  })

  it('totals and charts line up with the rows', () => {
    expect(report.totals).toEqual({ completed: 4, onTime: 2, late: 2, lateDays: 32, openOverdue: 1, hoursLogged: 13, onTimeRate: 0.5 })
    expect(report.charts.lateDaysByPerson).toEqual([
      { user: USERS.sneha, label: 'Sneha Pillai', value: 29 },
      { user: USERS.arun, label: 'Arun Krishnan', value: 3 },
      { user: USERS.priya, label: 'Priya Nair', value: 0 },
      { user: USERS.vijay, label: 'Vijay Kumar', value: 0 },
    ])
    expect(report.charts.onTimeRateByPerson.map((c) => c.value)).toEqual([0, 0.5, 1, null])
    expect(report.charts.completedByPerson.map((c) => [c.onTime, c.late])).toEqual([
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ])
  })

  it('reports the range only when both bounds are given, and applies it', () => {
    expect(report.range).toBeNull()
    const windowed = buildPeopleReport(users, ALL, { ...ctx, from: '2026-10-05', to: TODAY })
    expect(windowed.range).toEqual({ from: '2026-10-05', to: TODAY })
    expect(windowed.totals).toMatchObject({ completed: 1, onTime: 1, late: 0, lateDays: 0, hoursLogged: 9 })
    expect(windowed.rows.map((r) => r.user)).not.toContain(USERS.sneha) // hours outside the window, task completed outside too → still assigned
  })
})

describe('reports: buildLatenessLedger', () => {
  const rows = buildLatenessLedger(ALL, ctx, [P1, P2])

  it('has a row for every task that was late, is overdue, or had its deadline moved — nothing else', () => {
    expect(rows.map((r) => [r.task, r.kind, r.daysLate])).toEqual([
      ['T8', 'late', 29],
      ['T3', 'overdue', 4],
      ['T1', 'late', 3],
      ['T9', 'extended', 0],
      ['T7', 'extended', 0],
    ])
  })

  it('fills in project title, responsible people, dates, lateness vs original, moves and reasons', () => {
    const t1 = rows.find((r) => r.task === 'T1')!
    expect(t1).toMatchObject({
      subject: 'Procure bearings',
      project: P1.name,
      projectName: 'Grinder line',
      status: 'Completed',
      responsible: [USERS.arun],
      due: '2026-10-01',
      originalDue: '2026-09-25',
      completedOn: '2026-10-04',
      daysLate: 3,
      lateVsOriginal: 9,
      extensionCount: 1,
      extendedDays: 6,
      reasons: ['Supplier delay'],
      kind: 'late',
    })
    expect(t1.lastMove).toMatchObject({ from: '2026-09-25', to: '2026-10-01', days: 6, reason: 'Supplier delay' })
    const t3 = rows.find((r) => r.task === 'T3')!
    expect(t3).toMatchObject({ kind: 'overdue', completedOn: null, lateVsOriginal: 4, extensionCount: 0, lastMove: null, reasons: [] })
    const t9 = rows.find((r) => r.task === 'T9')!
    expect(t9).toMatchObject({ kind: 'extended', projectName: 'Autoclave', extendedDays: 10, reasons: ['Vendor'], originalDue: '2026-10-20' })
    const t7 = rows.find((r) => r.task === 'T7')!
    expect(t7).toMatchObject({ kind: 'extended', extensionCount: 0, extendedDays: 0 })
    expect(t7.lastMove?.days).toBe(-3)
  })

  it('falls back to the project name when no project list is supplied', () => {
    expect(buildLatenessLedger([T1], ctx)[0]!.projectName).toBe(P1.name)
  })

  it('ledgerToRows produces a header plus one string row per ledger row, with names and long dates', () => {
    const out = ledgerToRows(rows, users)
    expect(out[0]).toEqual([
      'Task',
      'Subject',
      'Project',
      'Status',
      'Responsible',
      'Original due',
      'Current due',
      'Completed on',
      'Days late',
      'Late vs original',
      'Deadline moves',
      'Days extended',
      'Reasons',
    ])
    expect(out).toHaveLength(rows.length + 1)
    expect(out.find((r) => r[0] === 'T1')).toEqual([
      'T1',
      'Procure bearings',
      'Grinder line',
      'Completed',
      'Arun Krishnan',
      '25 Sep 2026',
      '1 Oct 2026',
      '4 Oct 2026',
      '3',
      '9',
      '1',
      '6',
      'Supplier delay',
    ])
    expect(out.find((r) => r[0] === 'T3')![7]).toBe('')
    expect(ledgerToRows(rows).find((r) => r[0] === 'T1')![4]).toBe(USERS.arun) // no user list → ids
  })
})

describe('reports: buildDashboardKpis', () => {
  it('counts open / overdue / due this week / completed this month and the on-time rate', () => {
    const kpis = buildDashboardKpis(ALL, { ...ctx, weekStart: '2026-10-12', weekEnd: '2026-10-18', monthStart: '2026-10-01' })
    expect(kpis).toEqual({
      open: 5, // T3, T4, T5, T9, T10
      overdue: 1,
      dueThisWeek: 1, // T10 (16 Oct)
      completedThisMonth: 3, // T1, T2, T7 (T8 finished in September)
      onTimeRate: 2 / 3,
      hoursThisWeek: 9,
    })
  })

  it('onTimeRate is null without completions this month', () => {
    const kpis = buildDashboardKpis([T3, T4], { ...ctx, timeEntries: [], weekStart: '2026-10-12', weekEnd: '2026-10-18', monthStart: '2026-10-01' })
    expect(kpis).toMatchObject({ completedThisMonth: 0, onTimeRate: null, hoursThisWeek: 0 })
  })
})

describe('reports: small helpers', () => {
  it('countComments counts only real comments', () => {
    expect(countComments(comments)).toBe(6)
    expect(countComments({ X: [makeComment('X', '<p>a</p>', { comment_type: 'Info' })] })).toBe(0)
    expect(countComments(undefined)).toBe(0)
  })

  it('hoursByUser aggregates and sorts descending', () => {
    expect(hoursByUser(timeEntries)).toEqual([
      { user: USERS.arun, hours: 4 },
      { user: USERS.sneha, hours: 4 },
      { user: USERS.priya, hours: 3 },
      { user: USERS.vijay, hours: 2 },
    ])
    expect(hoursByUser([])).toEqual([])
  })
})
