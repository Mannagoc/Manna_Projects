import { describe, expect, it } from 'vitest'
import { BRAND_HEX, STATUS_HEX } from '@/lib/colors'
import { TODAY, USERS, dt, makeMeeting, makeTask } from '@/test/fixtures'
import { isCalendarViewType, isoLocal, meetingRoute, meetingToEvent, movedDates, resizedDates, taskEventColor, taskToEvent, unscheduledTasks } from '../calendarEvents'

describe('taskToEvent', () => {
  it('returns null without a due date', () => {
    expect(taskToEvent(makeTask({ exp_end_date: null }), TODAY)).toBeNull()
  })

  it('places a task on its due day (end exclusive) with the status colour', () => {
    const ev = taskToEvent(makeTask({ name: 'T1', subject: 'Wire', status: 'Working', exp_end_date: dt('2026-10-20', '17:00:00') }), TODAY)
    expect(ev).toMatchObject({ id: 'task:T1', title: 'Wire', start: '2026-10-20', end: '2026-10-21', allDay: true, backgroundColor: STATUS_HEX.working, editable: true })
    expect(ev?.classNames).toEqual(['mp-task'])
    expect(ev?.extendedProps).toEqual({ kind: 'task', name: 'T1', status: 'Working', closed: false, overdue: false })
  })

  it('spans start → due when both exist and the start is earlier', () => {
    const ev = taskToEvent(makeTask({ exp_start_date: dt('2026-10-16'), exp_end_date: dt('2026-10-20') }), TODAY)
    expect(ev).toMatchObject({ start: '2026-10-16', end: '2026-10-21' })
    const same = taskToEvent(makeTask({ exp_start_date: dt('2026-10-20'), exp_end_date: dt('2026-10-20') }), TODAY)
    expect(same).toMatchObject({ start: '2026-10-20', end: '2026-10-21' })
  })

  it('uses the danger colour for overdue tasks and mutes closed ones', () => {
    const overdue = taskToEvent(makeTask({ status: 'Open', exp_end_date: dt('2026-10-01') }), TODAY)
    expect(overdue?.backgroundColor).toBe(STATUS_HEX.overdue)
    expect(overdue?.classNames).toEqual(['mp-task', 'mp-task-overdue'])
    const done = taskToEvent(makeTask({ status: 'Completed', exp_end_date: dt('2026-10-01') }), TODAY)
    expect(done).toMatchObject({ backgroundColor: STATUS_HEX.completed, editable: false })
    expect(done?.classNames).toEqual(['mp-task', 'mp-task-closed'])
    expect(taskEventColor({ status: 'Cancelled', exp_end_date: dt('2026-10-01') }, TODAY)).toBe(STATUS_HEX.cancelled)
  })
})

describe('meetingToEvent / meetingRoute', () => {
  it('builds a timed brand-coloured read-only event', () => {
    const m = makeMeeting({ name: 'EV-1', subject: 'Stand-up', starts_on: dt('2026-10-14', '09:30:00'), ends_on: dt('2026-10-14', '10:00:00'), project: 'PROJ-0001' })
    const ev = meetingToEvent(m)
    expect(ev).toMatchObject({ id: 'meeting:EV-1', title: 'Stand-up', start: '2026-10-14T09:30:00', end: '2026-10-14T10:00:00', allDay: false, backgroundColor: BRAND_HEX, editable: false })
    expect(ev.extendedProps).toEqual({ kind: 'meeting', name: 'EV-1', project: 'PROJ-0001', date: '2026-10-14' })
    expect(meetingToEvent(makeMeeting({ ends_on: null, status: 'Cancelled' })).classNames).toEqual(['mp-meeting', 'mp-meeting-cancelled'])
  })

  it('deep-links to the meeting page', () => {
    expect(meetingRoute({ date: '2026-10-14', project: 'PROJ-0001' })).toBe('/meeting?date=2026-10-14&project=PROJ-0001')
    expect(meetingRoute({ date: '2026-10-14', project: null })).toBe('/meeting?date=2026-10-14')
    expect(meetingRoute({ date: '', project: null })).toBe('/meeting')
  })

  it('isoLocal swaps the space for a T', () => {
    expect(isoLocal('2026-10-14 09:30:00')).toBe('2026-10-14T09:30:00')
  })
})

describe('unscheduledTasks', () => {
  it('lists open tasks without a due date, most urgent first', () => {
    const tasks = [
      makeTask({ name: 'A', subject: 'zeta', priority: 'Low', exp_end_date: null }),
      makeTask({ name: 'B', subject: 'alpha', priority: 'Low', exp_end_date: null }),
      makeTask({ name: 'C', subject: 'urgent one', priority: 'Urgent', exp_end_date: null }),
      makeTask({ name: 'D', subject: 'done', status: 'Completed', exp_end_date: null }),
      makeTask({ name: 'E', subject: 'scheduled', exp_end_date: dt('2026-10-20') }),
    ]
    expect(unscheduledTasks(tasks).map((t) => t.name)).toEqual(['C', 'B', 'A'])
  })
})

describe('movedDates / resizedDates', () => {
  const task = makeTask({ exp_start_date: dt('2026-10-10', '09:00:00'), exp_end_date: dt('2026-10-14', '17:00:00') })

  it('moves start and due together, keeping the time parts', () => {
    expect(movedDates(task, 3)).toEqual({ start: '2026-10-13 09:00:00', due: '2026-10-17 17:00:00' })
    expect(movedDates({ exp_start_date: null, exp_end_date: dt('2026-10-14') }, -2)).toEqual({ due: '2026-10-12 00:00:00' })
    expect(movedDates(task, 0)).toEqual({})
  })

  it('resizes the start edge or the due edge independently', () => {
    expect(resizedDates(task, -1, 0)).toEqual({ start: '2026-10-09 09:00:00' })
    expect(resizedDates(task, 0, 2)).toEqual({ due: '2026-10-16 17:00:00' })
    expect(resizedDates(task, 1, 1)).toEqual({ start: '2026-10-11 09:00:00', due: '2026-10-15 17:00:00' })
    expect(resizedDates(task, 0, 0)).toEqual({})
  })

  it('gives a task without a start date one when its start edge is pulled', () => {
    expect(resizedDates({ exp_start_date: null, exp_end_date: dt('2026-10-14', '17:00:00') }, -3, 0)).toEqual({ start: '2026-10-11 00:00:00' })
  })
})

describe('isCalendarViewType', () => {
  it('accepts the four switcher views only', () => {
    expect(isCalendarViewType('dayGridMonth')).toBe(true)
    expect(isCalendarViewType('listWeek')).toBe(true)
    expect(isCalendarViewType('multiMonthYear')).toBe(false)
    expect(isCalendarViewType(USERS.arun)).toBe(false)
  })
})
