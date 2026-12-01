/**
 * CalendarView — FullCalendar (v6 core driven by `calendar/useFullCalendar`)
 * with month / week / day / list switchers. Tasks (after the scope's view
 * pipeline, so filters, search, Me mode and Show closed apply) are all-day
 * events on their due date — spanning start → due when both exist — coloured
 * by status, danger when overdue, muted when closed; meetings for the
 * visible range (`useMeetings`, tracked through `datesSet`) are a second,
 * brand-coloured source that deep-links to the meeting page. Editors drag an
 * event to reschedule (the due date goes through `useTaskActions().setDue`,
 * which asks for a reason when a due date already existed) and resize to
 * move the start or the due date; members get a read-only calendar. The
 * collapsible right tray lists unscheduled tasks: editors drag a row onto a
 * day (FullCalendar external `Draggable`) or pick a date per row.
 *
 * Props: `ViewProps` (scope, tasks, project, projects, isLoading, error,
 * onOpenTask, refetch). Default export is stable for ViewHost.
 */
import type { CalendarOptions, DatesSetArg, EventClickArg, EventDropArg, EventMountArg, FormatterInput } from '@fullcalendar/core'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin, { type DropArg, type EventResizeDoneArg } from '@fullcalendar/interaction'
import listPlugin from '@fullcalendar/list'
import timeGridPlugin from '@fullcalendar/timegrid'
import { CircleAlert } from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Task } from '@/domain/types'
import { addDays, diffDays, formatDateSmart, toDateString, toDatetime, today as todayFn } from '@/domain/dates'
import { applyViewPipeline, type ViewContext } from '@/domain/views'
import { errorMessage } from '@/api'
import { readStorage, useLocalStorage, writeStorage } from '@/lib/useLocalStorage'
import { Button, EmptyState, Skeleton } from '@/components/ui'
import { DueReasonDialog } from '@/components/task/DueReasonDialog'
import { useTaskActions } from '@/components/task/useTaskActions'
import { useMeetings } from '@/queries/useMeetings'
import { useUserMap, useUsers } from '@/queries/useUsers'
import { useCurrentUserId } from '@/store/session'
import { useViewState } from '@/store/viewState'
import type { ViewProps } from '../viewTypes'
import {
  DEFAULT_CALENDAR_VIEW,
  calendarViewKey,
  isCalendarViewType,
  meetingRoute,
  meetingToEvent,
  movedDates,
  resizedDates,
  taskToEvent,
  trayOpenKey,
  unscheduledTasks,
  type CalendarEventProps,
} from './calendar/calendarEvents'
import { UnscheduledTray } from './calendar/UnscheduledTray'
import { useFullCalendar } from './calendar/useFullCalendar'
import './calendar/calendar.css'

const PLUGINS = [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]
const HEADER_TOOLBAR: CalendarOptions['headerToolbar'] = { left: 'prev,next today', center: 'title', right: 'tray dayGridMonth,timeGridWeek,timeGridDay,listWeek' }
const BUTTON_TEXT: CalendarOptions['buttonText'] = { today: 'Today', month: 'Month', week: 'Week', day: 'Day', list: 'List' }
const TIME_FORMAT: FormatterInput = { hour: '2-digit', minute: '2-digit', hour12: false }

interface DateRange {
  from: string
  to: string
}

export default function CalendarView({ scope, tasks, project, projects, isLoading, error, onOpenTask, refetch }: ViewProps) {
  const { state } = useViewState(scope)
  const me = useCurrentUserId()
  const { data: users } = useUsers()
  const userMap = useUserMap()
  const actions = useTaskActions()
  const { canEdit } = actions
  const navigate = useNavigate()
  const today = todayFn()

  // ---- persisted UI: last calendar view type (read once; FullCalendar owns it afterwards) + tray
  const [initialView] = useState(() => {
    const stored = readStorage<unknown>(calendarViewKey(scope), DEFAULT_CALENDAR_VIEW)
    return isCalendarViewType(stored) ? stored : DEFAULT_CALENDAR_VIEW
  })
  const [trayOpen, setTrayOpen] = useLocalStorage<boolean>(trayOpenKey(scope), true)

  // ---- the view pipeline + events
  const allProjects = useMemo(() => projects ?? (project ? [project] : []), [projects, project])
  const ctx = useMemo<ViewContext>(() => ({ today, me, users: users ?? [], projects: allProjects }), [today, me, users, allProjects])
  const visible = useMemo(() => applyViewPipeline(tasks, state, ctx), [tasks, state, ctx])
  const taskByName = useMemo(() => new Map(tasks.map((t) => [t.name, t])), [tasks])
  const unscheduled = useMemo(() => unscheduledTasks(visible), [visible])

  const [range, setRange] = useState<DateRange | null>(null)
  const projectName = project?.name
  const meetingQuery = useMemo(() => ({ from: range?.from ?? today, to: range?.to ?? today, ...(projectName ? { project: projectName } : {}) }), [range, today, projectName])
  const { data: meetings } = useMeetings(meetingQuery, { enabled: range !== null })

  const events = useMemo(() => {
    const out = []
    for (const t of visible) {
      const ev = taskToEvent(t, today)
      if (ev) out.push(ev)
    }
    for (const m of meetings ?? []) out.push(meetingToEvent(m))
    return out
  }, [visible, meetings, today])

  // ---- editing (every change goes through useTaskActions; the calendar is reverted and follows the cache)
  const startRevert = useRef<{ task: Task; start: string | null } | null>(null)
  const changeDates = useCallback(
    (task: Task, change: { start?: string | null; due?: string | null }) => {
      if (change.start !== undefined && change.start !== task.exp_start_date) {
        // the due change below may be cancelled in the reason dialog; remember how to undo the start
        if (change.due !== undefined && task.exp_end_date) startRevert.current = { task, start: task.exp_start_date }
        actions.setStart(task, change.start)
      }
      if (change.due !== undefined) actions.setDue(task, change.due)
    },
    [actions],
  )
  const confirmDue = useCallback(
    (reason: string) => {
      startRevert.current = null
      actions.confirmDue(reason)
    },
    [actions],
  )
  const cancelDue = useCallback(() => {
    const undo = startRevert.current
    startRevert.current = null
    if (undo) actions.setStart(taskByName.get(undo.task.name) ?? undo.task, undo.start)
    actions.cancelDue()
  }, [actions, taskByName])

  const onEventClick = useCallback(
    (arg: EventClickArg) => {
      arg.jsEvent.preventDefault()
      const props = arg.event.extendedProps as CalendarEventProps
      if (props.kind === 'task') onOpenTask(props.name)
      else navigate(meetingRoute(props))
    },
    [onOpenTask, navigate],
  )
  const onEventDrop = useCallback(
    (arg: EventDropArg) => {
      const props = arg.event.extendedProps as CalendarEventProps
      const next = arg.event.start
      const prev = arg.oldEvent.start
      arg.revert()
      if (props.kind !== 'task' || !next || !prev) return
      const task = taskByName.get(props.name)
      if (!task) return
      changeDates(task, movedDates(task, diffDays(toDateString(next), toDateString(prev))))
    },
    [taskByName, changeDates],
  )
  const onEventResize = useCallback(
    (arg: EventResizeDoneArg) => {
      const props = arg.event.extendedProps as CalendarEventProps
      const ev = arg.event
      const old = arg.oldEvent
      const startDays = ev.start && old.start ? diffDays(toDateString(ev.start), toDateString(old.start)) : 0
      const endDays = ev.end && old.end ? diffDays(toDateString(ev.end), toDateString(old.end)) : 0
      arg.revert()
      if (props.kind !== 'task') return
      const task = taskByName.get(props.name)
      if (!task) return
      changeDates(task, resizedDates(task, startDays, endDays))
    },
    [taskByName, changeDates],
  )
  const onDrop = useCallback(
    (arg: DropArg) => {
      const name = arg.draggedEl.getAttribute('data-tray-task') ?? arg.draggedEl.closest<HTMLElement>('[data-tray-task]')?.getAttribute('data-tray-task')
      const task = name ? taskByName.get(name) : undefined
      if (!task) return
      actions.setDue(task, toDatetime(toDateString(arg.date)))
    },
    [taskByName, actions],
  )
  const onDatesSet = useCallback(
    (arg: DatesSetArg) => {
      const from = toDateString(arg.start)
      const to = addDays(toDateString(arg.end), -1)
      setRange((cur) => (cur && cur.from === from && cur.to === to ? cur : { from, to }))
      if (isCalendarViewType(arg.view.type)) writeStorage(calendarViewKey(scope), arg.view.type)
    },
    [scope],
  )
  const onEventDidMount = useCallback(
    (arg: EventMountArg) => {
      const props = arg.event.extendedProps as CalendarEventProps
      const el = arg.el
      el.setAttribute('data-testid', props.kind === 'task' ? 'calendar-task' : 'calendar-meeting')
      el.setAttribute('data-event', props.name)
      el.setAttribute('role', 'button')
      if (props.kind === 'task') {
        const task = taskByName.get(props.name)
        const due = task?.exp_end_date ? formatDateSmart(task.exp_end_date, today, false) : ''
        el.title = `${arg.event.title}${due ? ` · due ${due}` : ''}${props.overdue ? ' · overdue' : ''}`
      } else {
        el.title = `${arg.event.title} · ${arg.timeText || 'meeting'}`
      }
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          el.click()
        }
      })
    },
    [taskByName, today],
  )

  const customButtons = useMemo<CalendarOptions['customButtons']>(
    () => ({ tray: { text: `Unscheduled (${unscheduled.length})`, hint: 'Show or hide the unscheduled tasks', click: () => setTrayOpen((open) => !open) } }),
    [unscheduled.length, setTrayOpen],
  )

  const options: CalendarOptions = {
    plugins: PLUGINS,
    initialView,
    headerToolbar: HEADER_TOOLBAR,
    buttonText: BUTTON_TEXT,
    customButtons,
    firstDay: 1,
    height: '100%',
    nowIndicator: true,
    navLinks: true,
    dayMaxEvents: true,
    eventDisplay: 'block',
    eventTimeFormat: TIME_FORMAT,
    slotLabelFormat: TIME_FORMAT,
    noEventsContent: 'Nothing scheduled this week',
    editable: canEdit,
    eventResizableFromStart: canEdit,
    droppable: canEdit,
    dragRevertDuration: 0,
    events,
    eventClick: onEventClick,
    eventDrop: onEventDrop,
    eventResize: onEventResize,
    drop: onDrop,
    datesSet: onDatesSet,
    eventDidMount: onEventDidMount,
  }
  const containerRef = useFullCalendar(options)

  // ---- states
  if (isLoading && tasks.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3" aria-busy="true" data-testid="calendar-view-loading">
        <div className="flex items-center gap-2">
          <Skeleton width={120} height={28} />
          <Skeleton variant="text" width={160} className="ml-auto" />
          <Skeleton width={260} height={28} className="ml-auto" />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-7 gap-px overflow-hidden rounded-card border border-border bg-border">
          {Array.from({ length: 35 }, (_, i) => (
            <div key={i} className="bg-bg p-1">
              {i % 4 === 1 && <Skeleton variant="text" width="80%" className="mt-5" />}
            </div>
          ))}
        </div>
      </div>
    )
  }
  if (error && tasks.length === 0) {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Tasks could not load"
        description={errorMessage(error)}
        action={refetch ? <Button onClick={() => refetch()}>Try again</Button> : undefined}
        className="min-h-0 flex-1"
        data-testid="calendar-view-error"
      />
    )
  }

  return (
    <div className="flex min-h-0 flex-1" data-testid="calendar-view">
      <div className="relative min-h-0 min-w-0 flex-1">
        <div ref={containerRef} className="mp-calendar absolute inset-0 p-3" data-tray-open={trayOpen ? '' : undefined} data-testid="calendar-root" />
      </div>
      {trayOpen && <UnscheduledTray tasks={unscheduled} users={userMap} canEdit={canEdit} onOpen={onOpenTask} onSetDue={(task, due) => actions.setDue(task, due)} onClose={() => setTrayOpen(false)} />}
      <DueReasonDialog
        open={actions.pendingDue !== null}
        from={actions.pendingDue?.task.exp_end_date ?? null}
        to={actions.pendingDue?.due ?? null}
        subject={actions.pendingDue?.task.subject}
        onConfirm={confirmDue}
        onCancel={cancelDue}
      />
    </div>
  )
}
