import { describe, expect, it } from 'vitest'
import type { LatenessContext } from '@/domain/deadlines'
import { TODAY, USERS, dt, makeCompletedTask, makeProject, makeTask, makeTimeEntry, makeUser } from '@/test/fixtures'
import { dashboardKpis, lateDaysByPerson, priorityBreakdown, projectCards, scopeTasks, statusSlices, tasksByAssignee, workloadChart } from '../dashboardModel'

const users = [makeUser(USERS.arun), makeUser(USERS.priya), makeUser(USERS.vijay)]
const ctx: LatenessContext = { today: TODAY }

const tasks = [
  makeTask({ name: 'open1', project: 'PROJ-0001', priority: 'High', exp_end_date: dt('2026-10-20'), expected_time: 8, assignees: [USERS.arun] }),
  makeTask({ name: 'overdue1', project: 'PROJ-0001', priority: 'Urgent', exp_end_date: dt('2026-10-10'), assignees: [USERS.priya] }),
  makeTask({ name: 'unassigned', project: 'PROJ-0002', priority: 'Low', exp_end_date: dt('2026-10-16'), expected_time: 4 }),
  makeCompletedTask('2026-10-05', '2026-10-08', { name: 'late1', project: 'PROJ-0001', completed_by: USERS.priya }),
  makeCompletedTask('2026-10-06', '2026-10-06', { name: 'ontime1', project: 'PROJ-0001', completed_by: USERS.arun }),
  makeCompletedTask('2026-09-20', '2026-09-22', { name: 'lastMonth', project: 'PROJ-0002', completed_by: USERS.vijay }),
  makeTask({ name: 'cancelled', project: 'PROJ-0002', status: 'Cancelled', assignees: [USERS.vijay] }),
]

describe('scopeTasks', () => {
  it('narrows to a project and to a person (assignee or completer)', () => {
    expect(scopeTasks(tasks, { project: 'PROJ-0002', mine: null }).map((t) => t.name)).toEqual(['unassigned', 'lastMonth', 'cancelled'])
    expect(scopeTasks(tasks, { project: null, mine: USERS.priya }).map((t) => t.name)).toEqual(['overdue1', 'late1'])
    expect(scopeTasks(tasks, { project: 'PROJ-0001', mine: USERS.arun }).map((t) => t.name)).toEqual(['open1', 'ontime1'])
  })
})

describe('breakdowns', () => {
  it('counts every status (zeros kept) with its hex colour', () => {
    const slices = statusSlices(tasks)
    expect(slices.map((s) => s.key)).toEqual(['Open', 'Working', 'Pending Review', 'Overdue', 'Completed', 'Cancelled'])
    expect(slices.find((s) => s.key === 'Open')?.count).toBe(3)
    expect(slices.find((s) => s.key === 'Completed')?.count).toBe(3)
    expect(slices.find((s) => s.key === 'Working')?.count).toBe(0)
    expect(slices.every((s) => /^#[0-9a-f]{6}$/i.test(s.color))).toBe(true)
  })
  it('breaks open tasks down by priority, most urgent first', () => {
    const p = priorityBreakdown(tasks)
    expect(p.map((x) => [x.key, x.count])).toEqual([
      ['Urgent', 1],
      ['High', 1],
      ['Medium', 0],
      ['Low', 1],
    ])
  })
})

describe('tasksByAssignee', () => {
  it('buckets open / overdue / completed per person with an Unassigned bucket, busiest first', () => {
    const rows = tasksByAssignee(tasks, users, TODAY)
    const priya = rows.find((r) => r.user === USERS.priya)!
    expect(priya).toMatchObject({ label: 'Priya Nair', open: 0, overdue: 1, completed: 1, total: 2 })
    const arun = rows.find((r) => r.user === USERS.arun)!
    expect(arun).toMatchObject({ open: 1, overdue: 0, completed: 1, total: 2 })
    expect(rows.find((r) => r.label === 'Unassigned')).toMatchObject({ open: 1, total: 1 })
    // cancelled tasks are ignored, so Vijay only has last month's completion
    expect(rows.find((r) => r.user === USERS.vijay)).toMatchObject({ completed: 1, total: 1 })
    expect(rows[0]!.total).toBeGreaterThanOrEqual(rows[rows.length - 1]!.total)
    expect(tasksByAssignee(tasks, users, TODAY, 1)).toHaveLength(1)
  })
})

describe('lateDaysByPerson', () => {
  it('adds completed-late days and days still overdue today', () => {
    const rows = lateDaysByPerson(tasks, users, ctx)
    const priya = rows.find((r) => r.user === USERS.priya)!
    // late1: 3 days late; overdue1: due 10 Oct, today 14 Oct → 4 days
    expect(priya).toMatchObject({ completedLate: 3, stillOverdue: 4, total: 7 })
    const vijay = rows.find((r) => r.user === USERS.vijay)!
    expect(vijay).toMatchObject({ completedLate: 2, stillOverdue: 0 })
    expect(rows.find((r) => r.user === USERS.arun)).toBeUndefined()
    expect(rows[0]!.user).toBe(USERS.priya)
  })
})

describe('workloadChart', () => {
  it('sums remaining estimate hours over the next 14 days against capacity', () => {
    const w = workloadChart(tasks, users, TODAY)
    expect(w.from).toBe(TODAY)
    expect(w.to).toBe('2026-10-27')
    // 10 working days × 8h
    expect(w.capacity).toBe(80)
    expect(w.rows).toEqual([{ user: USERS.arun, label: 'Arun Krishnan', hours: 8, capacity: 80 }])
  })
})

describe('projectCards', () => {
  it('counts open / overdue tasks, flags late projects and sorts active first', () => {
    const projects = [
      makeProject({ name: 'PROJ-0002', project_name: 'Autoclave', status: 'Completed', percent_complete: 100 }),
      makeProject({ name: 'PROJ-0001', project_name: 'Grinder line', expected_end_date: '2026-10-01', percent_complete: 40 }),
    ]
    const cards = projectCards(projects, tasks, TODAY)
    expect(cards.map((c) => c.project.name)).toEqual(['PROJ-0001', 'PROJ-0002'])
    expect(cards[0]).toMatchObject({ open: 2, overdue: 1, late: true, closed: false })
    expect(cards[1]).toMatchObject({ open: 1, overdue: 0, late: false, closed: true })
  })
})

describe('dashboardKpis', () => {
  it('reports this month against last month', () => {
    const entries = [makeTimeEntry({ user: USERS.arun, hours: 2.5, date: '2026-10-13' }), makeTimeEntry({ user: USERS.arun, hours: 1, date: '2026-10-05' })]
    const k = dashboardKpis(tasks, { ...ctx, timeEntries: entries })
    expect(k.weekStart).toBe('2026-10-12')
    expect(k.weekEnd).toBe('2026-10-18')
    expect(k.monthStart).toBe('2026-10-01')
    expect(k.current).toMatchObject({ open: 3, overdue: 1, dueThisWeek: 1, completedThisMonth: 2, hoursThisWeek: 2.5 })
    expect(k.current.onTimeRate).toBeCloseTo(0.5)
    expect(k.previousMonth.completedThisMonth).toBe(1)
    expect(k.previousMonth.onTimeRate).toBe(0)
  })
})
