/**
 * Pure helpers for the Calendar view: tasks and meetings → FullCalendar
 * `EventInput`s, the unscheduled tray list, the dates a drag / resize
 * produces, and the meeting deep link. No React, unit-tested.
 */
import type { EventInput } from '@fullcalendar/core'
import type { Meeting, Task, TaskStatus } from '@/domain/types'
import { PRIORITY_RANK, isClosedStatus } from '@/domain/constants'
import { addDays, dateOnly, toDatetime } from '@/domain/dates'
import { isOverdue } from '@/domain/deadlines'
import { BRAND_HEX, STATUS_HEX, contrastText, statusHex } from '@/lib/colors'

export const TASK_EVENT_PREFIX = 'task:'
export const MEETING_EVENT_PREFIX = 'meeting:'

export interface TaskEventProps {
  kind: 'task'
  name: string
  status: TaskStatus
  closed: boolean
  overdue: boolean
}

export interface MeetingEventProps {
  kind: 'meeting'
  name: string
  project: string | null
  /** `YYYY-MM-DD` of `starts_on` (the meeting page's `?date=`). */
  date: string
}

export type CalendarEventProps = TaskEventProps | MeetingEventProps

export const CALENDAR_VIEW_TYPES = ['dayGridMonth', 'timeGridWeek', 'timeGridDay', 'listWeek'] as const
export type CalendarViewType = (typeof CALENDAR_VIEW_TYPES)[number]
export const DEFAULT_CALENDAR_VIEW: CalendarViewType = 'dayGridMonth'

export function isCalendarViewType(value: unknown): value is CalendarViewType {
  return typeof value === 'string' && (CALENDAR_VIEW_TYPES as readonly string[]).includes(value)
}

/** localStorage keys (per scope). */
export function calendarViewKey(scope: string): string {
  return `manna-projects.calendar.view.${scope}`
}
export function trayOpenKey(scope: string): string {
  return `manna-projects.calendar.tray.${scope}`
}

/** `YYYY-MM-DD HH:mm:ss` → `YYYY-MM-DDTHH:mm:ss` (FullCalendar parses it as local time). */
export function isoLocal(datetime: string): string {
  return datetime.trim().replace(' ', 'T')
}

/** Hex colour of a task on the calendar: danger when overdue, else the status colour. */
export function taskEventColor(task: Pick<Task, 'status' | 'exp_end_date'>, today: string): string {
  return isOverdue(task, today) ? STATUS_HEX.overdue : statusHex(task.status)
}

/**
 * All-day event for a task with a due date. When a start date precedes the
 * due date the event spans start → due (FullCalendar ends are exclusive, so
 * `end` is the day after the due date). Closed tasks are muted and not editable.
 */
export function taskToEvent(task: Task, today: string): EventInput | null {
  const due = dateOnly(task.exp_end_date)
  if (!due) return null
  const start = dateOnly(task.exp_start_date)
  const spans = start !== null && start < due
  const color = taskEventColor(task, today)
  const closed = isClosedStatus(task.status)
  const overdue = isOverdue(task, today)
  const props: TaskEventProps = { kind: 'task', name: task.name, status: task.status, closed, overdue }
  return {
    id: `${TASK_EVENT_PREFIX}${task.name}`,
    title: task.subject,
    start: spans ? start : due,
    end: addDays(due, 1),
    allDay: true,
    backgroundColor: color,
    borderColor: color,
    textColor: contrastText(color),
    editable: !closed,
    classNames: ['mp-task', closed ? 'mp-task-closed' : '', overdue ? 'mp-task-overdue' : ''].filter(Boolean),
    extendedProps: props,
  }
}

/** Timed, read-only event in the brand colour; clicking it opens the meeting page. */
export function meetingToEvent(meeting: Meeting): EventInput {
  const props: MeetingEventProps = { kind: 'meeting', name: meeting.name, project: meeting.project, date: dateOnly(meeting.starts_on) ?? '' }
  return {
    id: `${MEETING_EVENT_PREFIX}${meeting.name}`,
    title: meeting.subject,
    start: isoLocal(meeting.starts_on),
    end: meeting.ends_on ? isoLocal(meeting.ends_on) : undefined,
    allDay: false,
    backgroundColor: BRAND_HEX,
    borderColor: BRAND_HEX,
    textColor: '#ffffff',
    editable: false,
    classNames: ['mp-meeting', meeting.status === 'Cancelled' ? 'mp-meeting-cancelled' : ''].filter(Boolean),
    extendedProps: props,
  }
}

/** Route of the meeting page for a meeting event. */
export function meetingRoute(props: Pick<MeetingEventProps, 'date' | 'project'>): string {
  const params = new URLSearchParams()
  if (props.date) params.set('date', props.date)
  if (props.project) params.set('project', props.project)
  const q = params.toString()
  return q ? `/meeting?${q}` : '/meeting'
}

/** Open tasks without a due date, most urgent first, then by subject. */
export function unscheduledTasks(tasks: readonly Task[]): Task[] {
  return tasks
    .filter((t) => !dateOnly(t.exp_end_date) && !isClosedStatus(t.status))
    .sort((a, b) => (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0) || a.subject.localeCompare(b.subject, undefined, { sensitivity: 'base', numeric: true }))
}

export interface DateChange {
  /** `undefined` = unchanged. */
  start?: string | null
  due?: string | null
}

/** Dates after dragging the whole event by `days` (start only when the task has one; time parts kept). */
export function movedDates(task: Pick<Task, 'exp_start_date' | 'exp_end_date'>, days: number): DateChange {
  if (days === 0) return {}
  const out: DateChange = {}
  if (task.exp_start_date) out.start = addDays(task.exp_start_date, days)
  if (task.exp_end_date) out.due = addDays(task.exp_end_date, days)
  return out
}

/**
 * Dates after resizing: `startDays` moves the start edge (a task without a
 * start date gets one relative to its due date), `endDays` moves the due date.
 */
export function resizedDates(task: Pick<Task, 'exp_start_date' | 'exp_end_date'>, startDays: number, endDays: number): DateChange {
  const out: DateChange = {}
  const due = dateOnly(task.exp_end_date)
  if (startDays !== 0) {
    if (task.exp_start_date) out.start = addDays(task.exp_start_date, startDays)
    else if (due) out.start = toDatetime(addDays(due, startDays))
  }
  if (endDays !== 0 && task.exp_end_date) out.due = addDays(task.exp_end_date, endDays)
  return out
}
