import { describe, expect, it } from 'vitest'
import { TODAY, USERS, dt, makeTask } from '@/test/fixtures'
import { memberStats, overdueTasks, recentTasks, scheduleSummary, statusBreakdown, taskCounts, upcomingTasks } from '../overviewStats'

const tasks = [
  makeTask({ name: 'A', subject: 'A', status: 'Open', exp_end_date: dt('2026-10-10'), assignees: [USERS.arun], modified: dt('2026-10-13', '09:00:00') }), // 4d overdue
  makeTask({ name: 'B', subject: 'B', status: 'Working', exp_end_date: dt('2026-10-12'), assignees: [USERS.arun, USERS.priya], modified: dt('2026-10-14', '09:00:00') }), // 2d overdue
  makeTask({ name: 'C', subject: 'C', status: 'Open', exp_end_date: dt('2026-10-16'), assignees: [USERS.priya], modified: dt('2026-10-12', '09:00:00') }), // upcoming
  makeTask({ name: 'D', subject: 'D', status: 'Open', exp_end_date: dt('2026-10-30'), modified: dt('2026-10-01', '09:00:00') }), // later
  makeTask({ name: 'E', subject: 'E', status: 'Completed', exp_end_date: dt('2026-10-01'), completed_on: '2026-10-01', completed_by: USERS.arun, assignees: [], expected_time: 4, modified: dt('2026-10-02', '09:00:00') }),
  makeTask({ name: 'F', subject: 'F', status: 'Cancelled', exp_end_date: dt('2026-10-01'), modified: dt('2026-10-03', '09:00:00') }),
]

describe('overview stats', () => {
  it('counts statuses, dropping empty slices', () => {
    expect(statusBreakdown(tasks).map((s) => [s.status, s.value])).toEqual([
      ['Open', 3],
      ['Working', 1],
      ['Completed', 1],
      ['Cancelled', 1],
    ])
  })
  it('lists overdue tasks most late first', () => {
    expect(overdueTasks(tasks, TODAY).map((o) => [o.task.name, o.daysLate])).toEqual([
      ['A', 4],
      ['B', 2],
    ])
  })
  it('lists upcoming deadlines within the window', () => {
    expect(upcomingTasks(tasks, TODAY).map((t) => t.name)).toEqual(['C'])
    expect(upcomingTasks(tasks, TODAY, 30).map((t) => t.name)).toEqual(['C', 'D'])
  })
  it('orders recent tasks by modification', () => {
    expect(recentTasks(tasks, 3).map((t) => t.name)).toEqual(['B', 'A', 'C'])
  })
  it('counts per member', () => {
    expect(memberStats(tasks, [USERS.pm], TODAY)).toEqual([
      { user: USERS.pm, open: 0, overdue: 0, done: 0 },
      { user: USERS.arun, open: 2, overdue: 2, done: 1 },
      { user: USERS.priya, open: 2, overdue: 1, done: 0 },
    ])
  })
  it('totals the project', () => {
    expect(taskCounts(tasks, TODAY)).toEqual({ total: 6, open: 4, overdue: 2, completed: 1, cancelled: 1, estimatedHours: 4 })
  })
  it('summarises the planned schedule', () => {
    const s = scheduleSummary({ expected_start_date: '2026-10-05', expected_end_date: '2026-10-24', status: 'Open', percent_complete: 40 }, TODAY)
    expect(s).toEqual({ start: '2026-10-05', end: '2026-10-24', plannedDays: 20, elapsedPercent: 50, daysRemaining: 10, late: false })
    expect(scheduleSummary({ expected_start_date: null, expected_end_date: '2026-10-01', status: 'Open', percent_complete: 40 }, TODAY)).toMatchObject({ late: true, daysRemaining: -13, plannedDays: null, elapsedPercent: null })
    expect(scheduleSummary({ expected_start_date: null, expected_end_date: '2026-10-01', status: 'Completed', percent_complete: 100 }, TODAY).late).toBe(false)
  })
})
