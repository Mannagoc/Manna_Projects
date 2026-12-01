import { describe, expect, it } from 'vitest'
import {
  UNASSIGNED_USER,
  capacityStatus,
  hoursPerUserPerDay,
  taskDays,
  taskHoursByDay,
  workloadMatrix,
  workloadTotals,
} from '@/domain/workload'
import { DEFAULT_CAPACITY_HOURS } from '@/domain/constants'
import { USERS, dt, makeTask } from '@/test/fixtures'

// Thu 15 → Tue 20 Oct 2026 spans a weekend (Sat 17, Sun 18).
const THU = '2026-10-15'
const FRI = '2026-10-16'
const SAT = '2026-10-17'
const SUN = '2026-10-18'
const MON = '2026-10-19'
const TUE = '2026-10-20'

describe('workload: taskDays', () => {
  it('spreads start..due over working days only by default', () => {
    expect(taskDays({ exp_start_date: dt(THU), exp_end_date: dt(TUE) })).toEqual([THU, FRI, MON, TUE])
  })

  it('includes weekends on request', () => {
    expect(taskDays({ exp_start_date: dt(THU), exp_end_date: dt(TUE) }, true)).toEqual([THU, FRI, SAT, SUN, MON, TUE])
  })

  it('lands entirely on the due day with only a due date, and on the start day with only a start', () => {
    expect(taskDays({ exp_start_date: null, exp_end_date: dt(TUE, '17:00:00') })).toEqual([TUE])
    expect(taskDays({ exp_start_date: dt(THU), exp_end_date: null })).toEqual([THU])
  })

  it('is empty when the task is undated', () => {
    expect(taskDays({ exp_start_date: null, exp_end_date: null })).toEqual([])
  })

  it('falls back to the due day when start > due or the whole range is a weekend', () => {
    expect(taskDays({ exp_start_date: dt(TUE), exp_end_date: dt(THU) })).toEqual([THU])
    expect(taskDays({ exp_start_date: dt(SAT), exp_end_date: dt(SUN) })).toEqual([SUN])
  })
})

describe('workload: taskHoursByDay', () => {
  it('splits the estimate evenly over the working days', () => {
    const t = makeTask({ exp_start_date: dt(THU), exp_end_date: dt(TUE), expected_time: 8 })
    expect(taskHoursByDay(t)).toEqual({ [THU]: 2, [FRI]: 2, [MON]: 2, [TUE]: 2 })
  })

  it('puts everything on the due day when there is no start', () => {
    const t = makeTask({ exp_end_date: dt(MON), expected_time: 5 })
    expect(taskHoursByDay(t)).toEqual({ [MON]: 5 })
  })

  it('rounds the per-day share to 2 decimals', () => {
    const t = makeTask({ exp_start_date: dt(THU), exp_end_date: dt(MON), expected_time: 10 }) // 3 working days
    expect(taskHoursByDay(t)).toEqual({ [THU]: 3.33, [FRI]: 3.33, [MON]: 3.33 })
  })

  it('scales by the remaining progress when asked', () => {
    const t = makeTask({ exp_end_date: dt(MON), expected_time: 8, progress: 75 })
    expect(taskHoursByDay(t, { remaining: true })).toEqual({ [MON]: 2 })
    expect(taskHoursByDay(t)).toEqual({ [MON]: 8 })
  })

  it('is empty for undated tasks and zero for tasks without an estimate', () => {
    expect(taskHoursByDay(makeTask({ expected_time: 8 }))).toEqual({})
    expect(taskHoursByDay(makeTask({ exp_end_date: dt(MON) }))).toEqual({ [MON]: 0 })
  })
})

describe('workload: hoursPerUserPerDay', () => {
  const days = [THU, FRI, MON, TUE]

  it('counts a multi-assignee task fully for every assignee (ClickUp behaviour)', () => {
    const t = makeTask({ name: 'T1', exp_end_date: dt(MON), expected_time: 6, assignees: [USERS.arun, USERS.priya] })
    const m = hoursPerUserPerDay([t], days)
    expect(m.get(USERS.arun)).toEqual({ [MON]: [{ name: 'T1', hours: 6 }] })
    expect(m.get(USERS.priya)).toEqual({ [MON]: [{ name: 'T1', hours: 6 }] })
  })

  it('files unassigned tasks under UNASSIGNED_USER', () => {
    const t = makeTask({ name: 'T1', exp_end_date: dt(MON), expected_time: 3 })
    expect(hoursPerUserPerDay([t], days).get(UNASSIGNED_USER)).toEqual({ [MON]: [{ name: 'T1', hours: 3 }] })
  })

  it('skips closed tasks unless includeClosed, and days outside the window', () => {
    const done = makeTask({ name: 'D', status: 'Completed', exp_end_date: dt(MON), expected_time: 4, assignees: [USERS.arun] })
    const cancelled = makeTask({ name: 'C', status: 'Cancelled', exp_end_date: dt(MON), expected_time: 4, assignees: [USERS.arun] })
    const outside = makeTask({ name: 'O', exp_end_date: dt('2026-11-02'), expected_time: 4, assignees: [USERS.arun] })
    expect(hoursPerUserPerDay([done, cancelled, outside], days).size).toBe(0)
    const withClosed = hoursPerUserPerDay([done, cancelled], days, { includeClosed: true })
    expect(withClosed.get(USERS.arun)?.[MON]?.map((s) => s.name)).toEqual(['D', 'C'])
  })

  it('accumulates several tasks on the same day', () => {
    const a = makeTask({ name: 'A', exp_end_date: dt(MON), expected_time: 3, assignees: [USERS.arun] })
    const b = makeTask({ name: 'B', exp_start_date: dt(FRI), exp_end_date: dt(MON), expected_time: 4, assignees: [USERS.arun] })
    const rec = hoursPerUserPerDay([a, b], days).get(USERS.arun)!
    expect(rec[MON]).toEqual([
      { name: 'A', hours: 3 },
      { name: 'B', hours: 2 },
    ])
    expect(rec[FRI]).toEqual([{ name: 'B', hours: 2 }])
  })
})

describe('workload: capacityStatus', () => {
  it('free / under / at / over against the 8h default', () => {
    expect(DEFAULT_CAPACITY_HOURS).toBe(8)
    expect(capacityStatus(0)).toBe('free')
    expect(capacityStatus(-1)).toBe('free')
    expect(capacityStatus(0.5)).toBe('under')
    expect(capacityStatus(7.99)).toBe('under')
    expect(capacityStatus(8)).toBe('at')
    expect(capacityStatus(8.000000001)).toBe('at') // float noise tolerated
    expect(capacityStatus(8.01)).toBe('over')
  })

  it('honours a custom capacity', () => {
    expect(capacityStatus(6, 6)).toBe('at')
    expect(capacityStatus(6, 4)).toBe('over')
    expect(capacityStatus(6, 10)).toBe('under')
  })
})

describe('workload: workloadMatrix', () => {
  const tasks = [
    // Arun: 4h on Thu and Fri (8h estimate over 2 days)...
    makeTask({ name: 'A1', exp_start_date: dt(THU), exp_end_date: dt(FRI), expected_time: 8, assignees: [USERS.arun] }),
    // ...plus 6h due Fri → Fri is over capacity (10h); Thu is under (4h)
    makeTask({ name: 'A2', exp_end_date: dt(FRI), expected_time: 6, assignees: [USERS.arun] }),
    // Priya: exactly 8h on Monday → 'at'
    makeTask({ name: 'P1', exp_end_date: dt(MON), expected_time: 8, assignees: [USERS.priya] }),
    // unassigned, dated
    makeTask({ name: 'U1', exp_end_date: dt(TUE), expected_time: 2 }),
    // unscheduled (no dates), open
    makeTask({ name: 'S1', expected_time: 5, assignees: [USERS.arun] }),
    // unscheduled but closed → not listed
    makeTask({ name: 'S2', status: 'Completed', expected_time: 5 }),
    // weekend-only task counted on its due day (Sat)
    makeTask({ name: 'W1', exp_end_date: dt(SAT), expected_time: 2, assignees: [USERS.vijay] }),
  ]
  const users = [USERS.arun, USERS.priya, USERS.vijay, USERS.sneha]
  const m = workloadMatrix(tasks, users, THU, TUE)

  it('has one column per calendar day in the window and one row per user, in the given order', () => {
    expect(m.days).toEqual([THU, FRI, SAT, SUN, MON, TUE])
    expect(m.rows.map((r) => r.user)).toEqual(users)
    expect(m.capacity).toBe(8)
  })

  it('flags under / over / at / free per cell and counts overDays', () => {
    const arun = m.rows[0]!
    const byDate = Object.fromEntries(arun.cells.map((c) => [c.date, c]))
    expect(byDate[THU]).toMatchObject({ hours: 4, status: 'under', capacity: 8, weekend: false })
    expect(byDate[FRI]).toMatchObject({ hours: 10, status: 'over' })
    expect(byDate[FRI]!.tasks.map((t) => t.name)).toEqual(['A1', 'A2'])
    expect(byDate[MON]).toMatchObject({ hours: 0, status: 'free' })
    expect(arun.overDays).toBe(1)
    expect(arun.totalHours).toBe(14)

    const priya = m.rows[1]!
    expect(priya.cells.find((c) => c.date === MON)).toMatchObject({ hours: 8, status: 'at' })
    expect(priya.overDays).toBe(0)
    expect(priya.totalHours).toBe(8)
  })

  it('gives a user with no work a row of free cells', () => {
    const sneha = m.rows[3]!
    expect(sneha.totalHours).toBe(0)
    expect(sneha.cells.every((c) => c.status === 'free' && c.hours === 0)).toBe(true)
  })

  it('marks weekend cells with zero capacity', () => {
    const priya = m.rows[1]!
    const sat = priya.cells.find((c) => c.date === SAT)!
    expect(sat).toMatchObject({ weekend: true, capacity: 0, hours: 0, status: 'free' })
    const vijaySat = m.rows[2]!.cells.find((c) => c.date === SAT)!
    expect(vijaySat).toMatchObject({ weekend: true, capacity: 0, hours: 2 })
  })

  it('collects dated-but-unassigned work in the unassigned row and undated open tasks in unscheduled', () => {
    expect(m.unassigned.user).toBe(UNASSIGNED_USER)
    expect(m.unassigned.cells.find((c) => c.date === TUE)).toMatchObject({ hours: 2 })
    expect(m.unassigned.totalHours).toBe(2)
    expect(m.unscheduled.map((t) => t.name)).toEqual(['S1'])
  })

  it('includes closed unscheduled tasks only with includeClosed', () => {
    const withClosed = workloadMatrix(tasks, users, THU, TUE, { includeClosed: true })
    expect(withClosed.unscheduled.map((t) => t.name)).toEqual(['S1', 'S2'])
  })

  it('applies a custom capacity to every cell and the matrix', () => {
    const small = workloadMatrix(tasks, [USERS.arun], THU, TUE, { capacity: 4 })
    const row = small.rows[0]!
    expect(small.capacity).toBe(4)
    expect(row.cells.find((c) => c.date === THU)).toMatchObject({ hours: 4, status: 'at', capacity: 4 })
    expect(row.cells.find((c) => c.date === FRI)).toMatchObject({ status: 'over' })
    expect(row.overDays).toBe(1)
  })

  it('workloadTotals reports hours against workdays × capacity', () => {
    const totals = workloadTotals(m)
    expect(totals).toEqual([
      { user: USERS.arun, hours: 14, capacity: 32 }, // 4 workdays × 8h
      { user: USERS.priya, hours: 8, capacity: 32 },
      { user: USERS.vijay, hours: 2, capacity: 32 },
      { user: USERS.sneha, hours: 0, capacity: 32 },
    ])
  })
})
