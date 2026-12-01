/**
 * MeetingPage — `/meeting?project=&date=`: the daily work-management meeting
 * (ARCHITECTURE §6 Meeting mode).
 *
 * Pick a date (default today) and a project (or all projects). "Start
 * meeting" creates an ERPNext Event (`event_category: Meeting`). Left rail:
 * members with open / overdue / done-since-last-meeting counts. Main: the
 * selected member's tasks grouped Overdue · Due today · In progress ·
 * Upcoming · Completed since the last meeting, every row with the inline
 * pickers plus a note field that posts a `📋 Daily meeting <date>:` comment.
 * Right rail: the minutes, auto-saved to `Event.description`. "End meeting"
 * sets the Event to Completed and shows a summary. Members (no edit rights)
 * can follow along read-only. Pure grouping lives in `meetingModel.ts`.
 *
 * Props: none (route element; reads `project` and `date` from the query string).
 */
import { AlarmClock, CalendarDays, CheckCircle2, CircleAlert, FolderKanban, Loader2, NotebookPen, Play, Square, Sun, Timer, Users, Video } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import type { Meeting, Task } from '@/domain/types'
import { isClosedStatus } from '@/domain/constants'
import { meetingNoteComment } from '@/domain/comments'
import { addDays, dateOnly, formatDateSmart, isDateString, nowDateTime, timePart, toDatetime, today as todayFn } from '@/domain/dates'
import { isOverdue } from '@/domain/deadlines'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { escapeHtml, htmlToText, sanitize, textToHtml } from '@/lib/html'
import { AvatarStack, Badge, Button, Card, EmptyState, SkeletonRows, Textarea, Tooltip, inputBaseClass } from '@/components/ui'
import { DatePicker, ProjectPicker } from '@/components/pickers'
import { ReadOnlyBanner } from '@/components/layout/ReadOnlyBanner'
import { Topbar } from '@/components/layout/Topbar'
import { DueReasonDialog, TaskRow, useTaskActions, useTaskModal } from '@/components/task'
import { useAddComment, useCreateMeeting, useUpdateMeeting } from '@/queries/mutations'
import { useMeetings } from '@/queries/useMeetings'
import { useProject, useProjects } from '@/queries/useProjects'
import { useAllTasks, useProjectTasks } from '@/queries/useTasks'
import { useUserMap, useUsers } from '@/queries/useUsers'
import { useCanEdit, useCurrentUser } from '@/store/session'
import { buildMembers, completedOn, meetingSubject, sectionsFor, type Member, type SectionKey } from './meetingModel'

const SECTIONS: ReadonlyArray<{ key: SectionKey; label: string; icon: ReactNode; tone: string; empty: string }> = [
  { key: 'overdue', label: 'Overdue', icon: <AlarmClock />, tone: 'text-danger-fg', empty: 'Nothing overdue.' },
  { key: 'today', label: 'Due today', icon: <Sun />, tone: 'text-warning-fg', empty: 'Nothing due today.' },
  { key: 'working', label: 'In progress', icon: <Timer />, tone: 'text-info-fg', empty: 'Nothing in progress.' },
  { key: 'upcoming', label: 'Upcoming', icon: <CalendarDays />, tone: 'text-text-2', empty: 'No upcoming tasks.' },
  { key: 'done', label: 'Completed since the last meeting', icon: <CheckCircle2 />, tone: 'text-success-fg', empty: 'Nothing completed yet.' },
]

const PROJECT_COLUMNS = ['exp_end_date', 'priority', 'progress'] as const
const ALL_COLUMNS = ['project', 'exp_end_date', 'priority', 'progress'] as const
const MINUTES_SAVE_DELAY = 1500

export default function MeetingPage() {
  const [params, setParams] = useSearchParams()
  const canEdit = useCanEdit()
  const me = useCurrentUser()
  const today = todayFn()
  const dateParam = params.get('date')
  const date = dateParam && isDateString(dateParam) ? dateParam : today
  const projectName = params.get('project') || null

  const setParam = (key: 'date' | 'project', value: string | null) => {
    const next = new URLSearchParams(params)
    if (value && !(key === 'date' && value === today)) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const { data: project } = useProject(projectName)
  const { data: projects } = useProjects()
  const { data: users } = useUsers()
  const userMap = useUserMap()
  const projectTasksQ = useProjectTasks(projectName, { refetchInterval: 30_000 })
  const allTasksQ = useAllTasks(true, { enabled: !projectName, refetchInterval: 30_000 })
  const tasksQ = projectName ? projectTasksQ : allTasksQ
  const tasks = useMemo(() => tasksQ.data ?? [], [tasksQ.data])

  // Today's meeting(s) plus the previous two weeks, to find "the last meeting".
  const meetingsQuery = useMemo(() => ({ from: addDays(date, -14), to: date, project: projectName ?? undefined }), [date, projectName])
  const meetingsQ = useMeetings(meetingsQuery)
  const todaysMeetings = useMemo(() => (meetingsQ.data ?? []).filter((m) => dateOnly(m.starts_on) === date), [meetingsQ.data, date])
  const meeting: Meeting | null = useMemo(() => todaysMeetings.find((m) => m.status === 'Open') ?? todaysMeetings[todaysMeetings.length - 1] ?? null, [todaysMeetings])
  const lastMeetingDate = useMemo(() => {
    const previous = (meetingsQ.data ?? []).map((m) => dateOnly(m.starts_on)).filter((d): d is string => d !== null && d < date)
    return previous.length > 0 ? previous[previous.length - 1]! : null
  }, [meetingsQ.data, date])
  const since = lastMeetingDate ?? addDays(date, -1)

  const members = useMemo(() => buildMembers(tasks, project ?? null, userMap, date, since), [tasks, project, userMap, date, since])
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  const selected: Member | null = useMemo(() => {
    if (picked !== undefined) return members.find((m) => m.id === picked) ?? members[0] ?? null
    return members.find((m) => m.overdue > 0) ?? members[0] ?? null
  }, [members, picked])
  const sections = useMemo(() => (selected ? sectionsFor(tasks, selected.id, date, since) : null), [tasks, selected, date, since])

  const actions = useTaskActions()
  const { open: openTask } = useTaskModal()
  const createMeeting = useCreateMeeting()
  const updateMeeting = useUpdateMeeting()
  const [notesPosted, setNotesPosted] = useState(0)

  const projectLabel = project ? project.project_name : (projectName ?? 'All projects')
  const columns = projectName ? PROJECT_COLUMNS : ALL_COLUMNS
  const ended = meeting?.status === 'Completed' || meeting?.status === 'Closed'

  const startMeeting = () => {
    if (!canEdit) return
    const starts_on = date === today ? nowDateTime() : toDatetime(date, '09:00')
    createMeeting.mutate(
      { subject: meetingSubject(projectLabel, date), starts_on, project: projectName, participants: users?.map((u) => u.name) },
      {
        onSuccess: () => toast.success('Meeting started'),
        onError: (e) => toast.error(errorMessage(e)),
      },
    )
  }

  const endMeeting = () => {
    if (!meeting || !canEdit) return
    updateMeeting.mutate(
      { id: meeting.name, patch: { status: 'Completed', ends_on: nowDateTime() } },
      {
        onSuccess: () => toast.success('Meeting ended'),
        onError: (e) => toast.error(errorMessage(e)),
      },
    )
  }

  const summary = useMemo(() => {
    const completedToday = tasks.filter((t) => t.status === 'Completed' && completedOn(t) === date).length
    const overdue = tasks.filter((t) => !isClosedStatus(t.status) && isOverdue(t, date)).length
    const open = tasks.filter((t) => !isClosedStatus(t.status)).length
    return { completedToday, overdue, open }
  }, [tasks, date])

  const loading = tasksQ.isLoading && !tasksQ.data

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="meeting-page">
      <Topbar
        breadcrumb={[{ label: 'Daily meeting', icon: <Video /> }]}
        actions={
          <div className="flex items-center gap-2">
            {meeting && (
              <Badge variant={ended ? 'success' : 'brand'} dot size="xs" data-testid="meeting-status">
                {ended ? `Ended ${timePart(meeting.ends_on) ?? ''}`.trim() : `Started ${timePart(meeting.starts_on) ?? ''}`.trim()}
              </Badge>
            )}
            {canEdit && !meeting && (
              <Button size="sm" variant="primary" leftIcon={<Play />} onClick={startMeeting} loading={createMeeting.isPending} disabled={meetingsQ.isLoading} data-testid="start-meeting">
                Start meeting
              </Button>
            )}
            {canEdit && meeting && !ended && (
              <Button size="sm" variant="danger" leftIcon={<Square />} onClick={endMeeting} loading={updateMeeting.isPending} data-testid="end-meeting">
                End meeting
              </Button>
            )}
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-1.5">
          <span className="text-xs font-medium uppercase tracking-wide text-text-3">Date</span>
          <DatePicker value={date} onChange={(d) => setParam('date', d ? dateOnly(d) : null)} withTime={false} label="Meeting date" size="sm" data-testid="meeting-date" />
          <span className="text-xs font-medium uppercase tracking-wide text-text-3">Project</span>
          <ProjectPicker value={projectName} onChange={(p) => setParam('project', p)} allowNone placeholder="All projects" projects={projects} size="sm" data-testid="meeting-project" />
          {lastMeetingDate && <span className="text-xs text-text-3">Last meeting {formatDateSmart(lastMeetingDate, today, false)}</span>}
        </div>
      </Topbar>
      <ReadOnlyBanner />

      {ended && meeting && <Summary meeting={meeting} summary={summary} notes={notesPosted} />}

      <div className="grid min-h-0 flex-1 grid-cols-[240px_minmax(0,1fr)_320px] overflow-hidden">
        <aside className="flex min-h-0 flex-col border-r border-border bg-bg-subtle" aria-label="Members">
          <div className="flex items-center gap-2 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-text-3">
            <Users className="size-3.5" aria-hidden="true" /> Members
            <span className="ml-auto tnum">{members.length}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {loading ? (
              <SkeletonRows rows={6} columns={1} className="px-2" />
            ) : members.length === 0 ? (
              <EmptyState size="sm" icon={Users} title="No members" description="Nobody has tasks in this scope yet." />
            ) : (
              <ul className="flex flex-col py-1" data-testid="meeting-members">
                {members.map((m) => {
                  const active = selected !== null && selected.id === m.id
                  return (
                    <li key={m.id ?? '__unassigned__'}>
                      <button
                        type="button"
                        onClick={() => setPicked(m.id)}
                        aria-current={active ? 'true' : undefined}
                        className={cn(
                          'flex w-full items-center gap-2.5 px-3 py-2 text-left outline-none transition-colors hover:bg-bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
                          active && 'bg-brand-soft',
                        )}
                        data-testid={`meeting-member-${m.id ?? 'unassigned'}`}
                      >
                        <AvatarStack users={[{ name: m.label, seed: m.id ?? 'unassigned', src: m.image }]} max={1} size="xs" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-text">{m.label}</span>
                          <span className="flex items-center gap-2 text-xs tnum text-text-3">
                            <span>{m.open} open</span>
                            {m.overdue > 0 && <span className="text-danger-fg">{m.overdue} overdue</span>}
                            {m.done > 0 && <span className="text-success-fg">{m.done} done</span>}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </aside>

        <section className="flex min-h-0 flex-col overflow-y-auto" aria-label="Tasks">
          {loading ? (
            <SkeletonRows rows={10} columns={4} className="px-2" />
          ) : tasksQ.error && !tasksQ.data ? (
            <EmptyState icon={CircleAlert} title="Tasks could not load" description={errorMessage(tasksQ.error)} action={<Button onClick={() => void tasksQ.refetch()}>Try again</Button>} className="h-full" />
          ) : !selected || !sections ? (
            <EmptyState icon={FolderKanban} title="Nothing to review" description="No open tasks in this scope. Pick another project or date." className="h-full" />
          ) : (
            <div className="flex flex-col gap-4 px-4 py-4" data-testid="meeting-sections">
              <h1 className="flex items-center gap-2 text-lg font-semibold text-text">
                {selected.label}
                <span className="text-sm font-normal text-text-3">{projectLabel}</span>
              </h1>
              {SECTIONS.map((s) => {
                const list = sections[s.key]
                return (
                  <Card key={s.key} padding="none" className="overflow-hidden" data-testid={`meeting-section-${s.key}`}>
                    <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                      <span className={cn('[&_svg]:size-4', s.tone)}>{s.icon}</span>
                      <h2 className="text-sm font-semibold text-text">{s.key === 'done' ? `Completed since ${formatDateSmart(since, today, false)}` : s.label}</h2>
                      <Badge variant="neutral" size="xs" className="tnum">
                        {list.length}
                      </Badge>
                    </div>
                    {list.length === 0 ? (
                      <p className="px-3 py-2 text-sm text-text-3">{s.empty}</p>
                    ) : (
                      <div className="overflow-x-auto">
                        {list.map((task) => (
                          <div key={task.name} className="border-b border-border last:border-b-0">
                            <TaskRow task={task} columns={columns} onOpen={openTask} users={userMap} today={today} actions={actions} projects={projects} members={project?.memberIds} showCheckbox={false} />
                            {canEdit && !ended && <NoteField task={task} date={date} onPosted={() => setNotesPosted((n) => n + 1)} />}
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                )
              })}
            </div>
          )}
        </section>

        <aside className="flex min-h-0 flex-col border-l border-border bg-bg-subtle" aria-label="Minutes">
          <div className="flex items-center gap-2 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-text-3">
            <NotebookPen className="size-3.5" aria-hidden="true" /> Minutes
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            {meeting ? (
              <Minutes key={meeting.name} meeting={meeting} readOnly={!canEdit || !!ended} />
            ) : (
              <EmptyState
                size="sm"
                icon={Video}
                title="No meeting yet"
                description={canEdit ? `Start the meeting for ${formatDateSmart(date, today, false)} to keep minutes on an ERPNext Event.` : 'The minutes appear here once a manager starts the meeting.'}
                action={
                  canEdit ? (
                    <Button size="sm" variant="primary" leftIcon={<Play />} onClick={startMeeting} loading={createMeeting.isPending}>
                      Start meeting
                    </Button>
                  ) : undefined
                }
              />
            )}
            <div className="mt-4 rounded-card border border-border bg-bg p-3 text-xs text-text-2" data-testid="meeting-live-summary">
              <p className="mb-1 font-semibold text-text">Right now</p>
              <p className="tnum">
                {summary.open} open · <span className={summary.overdue > 0 ? 'text-danger-fg' : ''}>{summary.overdue} overdue</span> · {summary.completedToday} completed today
                {notesPosted > 0 ? ` · ${notesPosted} note${notesPosted === 1 ? '' : 's'} posted` : ''}
              </p>
              {me && <p className="mt-1 text-text-3">Notes are posted as {me.full_name}.</p>}
            </div>
          </div>
        </aside>
      </div>

      <DueReasonDialog
        open={actions.pendingDue !== null}
        from={actions.pendingDue?.task.exp_end_date ?? null}
        to={actions.pendingDue?.due ?? null}
        subject={actions.pendingDue?.task.subject}
        onConfirm={actions.confirmDue}
        onCancel={actions.cancelDue}
      />
    </div>
  )
}

/** One-line note under a task row; Enter posts a `📋 Daily meeting <date>:` comment. */
function NoteField({ task, date, onPosted }: { task: Task; date: string; onPosted: () => void }) {
  const [text, setText] = useState('')
  const addComment = useAddComment()
  const post = () => {
    const note = text.trim()
    if (!note) return
    addComment.mutate(
      { task: task.name, html: meetingNoteComment(date, escapeHtml(note)) },
      {
        onSuccess: () => {
          setText('')
          onPosted()
          toast.success('Note posted to the task')
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    )
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      post()
    }
  }
  return (
    <div className="flex items-center gap-2 px-3 pb-2 pl-10">
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Meeting note… (Enter to post)"
        aria-label={`Meeting note for ${task.subject}`}
        className={cn(inputBaseClass, 'h-7 flex-1 px-2 text-xs')}
        disabled={addComment.isPending}
        data-testid="meeting-note-input"
      />
      {addComment.isPending && <Loader2 className="size-3.5 animate-spin text-text-3" aria-hidden="true" />}
    </div>
  )
}

/** Minutes editor bound to `Event.description`, auto-saved after a pause and on blur. */
function Minutes({ meeting, readOnly }: { meeting: Meeting; readOnly: boolean }) {
  const updateMeeting = useUpdateMeeting()
  const [text, setText] = useState(() => htmlToText(meeting.description ?? ''))
  const [dirty, setDirty] = useState(false)
  const timer = useRef<number | null>(null)
  const pending = useRef<string | null>(null)

  const save = (value: string) => {
    pending.current = null
    const html = value.trim() ? textToHtml(value) : null
    if ((html ?? '') === (meeting.description ?? '')) {
      setDirty(false)
      return
    }
    updateMeeting.mutate(
      { id: meeting.name, patch: { description: html } },
      {
        onSuccess: () => setDirty(false),
        onError: (e) => toast.error(errorMessage(e)),
      },
    )
  }

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    }
  }, [])

  const onChange = (value: string) => {
    setText(value)
    setDirty(true)
    pending.current = value
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      if (pending.current !== null) save(pending.current)
    }, MINUTES_SAVE_DELAY)
  }

  const flush = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    if (pending.current !== null) save(pending.current)
  }

  if (readOnly) {
    return meeting.description ? (
      <div className="prose-sm max-w-none text-sm text-text [&_p]:my-1" dangerouslySetInnerHTML={{ __html: sanitize(meeting.description) }} data-testid="meeting-minutes-readonly" />
    ) : (
      <p className="text-sm text-text-3">No minutes were written.</p>
    )
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Textarea
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onBlur={flush}
        autoGrow
        minRows={10}
        maxRows={40}
        placeholder="Decisions, blockers, who does what by when…"
        aria-label="Meeting minutes"
        data-testid="meeting-minutes"
      />
      <span className="text-xs text-text-3" aria-live="polite">
        {updateMeeting.isPending ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved to the meeting record'}
      </span>
    </div>
  )
}

function Summary({ meeting, summary, notes }: { meeting: Meeting; summary: { completedToday: number; overdue: number; open: number }; notes: number }) {
  return (
    <div className="flex flex-wrap items-center gap-4 border-b border-border bg-success/10 px-4 py-2 text-sm text-success-fg" role="status" data-testid="meeting-summary">
      <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
      <span className="font-medium">{meeting.subject} ended.</span>
      <Tooltip content="Tasks completed on the meeting date">
        <span className="tnum">{summary.completedToday} completed today</span>
      </Tooltip>
      <span className={cn('tnum', summary.overdue > 0 && 'text-danger-fg')}>{summary.overdue} still overdue</span>
      <span className="tnum">{summary.open} open</span>
      {notes > 0 && (
        <span className="tnum">
          {notes} note{notes === 1 ? '' : 's'} posted
        </span>
      )}
    </div>
  )
}
