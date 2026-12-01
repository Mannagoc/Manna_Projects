/**
 * ActivityView — the project-wide feed (project scope only), grouped by day,
 * newest first. Sources (see `activity/feed.ts`): task lifecycle events
 * derived from the task list, Version entries ("field: old → new", editors,
 * tolerant of empty results while tracking is off), the comments of the most
 * recently updated tasks (a window of `COMMENT_WINDOW` tasks fetched with
 * `useQueries`, "Load more" widens it) and ToDo assignment history (editors).
 * Filter chips All · Comments · Changes · Status plus a person filter. Every
 * row shows the actor, what happened, the task subject (opens the task) and
 * a relative time.
 *
 * Props: `ViewProps`. Default export is stable for ViewHost.
 */
import { useQueries } from '@tanstack/react-query'
import { Activity, ArrowRightLeft, CalendarClock, CircleAlert, CircleCheck, CirclePlus, ClipboardList, Pencil, SearchX } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import type { Comment } from '@/domain/types'
import { formatDateSmart, today as todayFn } from '@/domain/dates'
import { pluralize } from '@/domain/format'
import { errorMessage, getAdapter } from '@/api'
import { cn } from '@/lib/cn'
import { sanitize } from '@/lib/html'
import { Avatar, Button, EmptyState, SegmentedControl, Select, SkeletonRows, Spinner } from '@/components/ui'
import { keys } from '@/queries/keys'
import { useUserMap } from '@/queries/useUsers'
import { useAssignmentHistory, useVersionsFor } from '@/queries/useVersions'
import { useCanEdit, useSessionReady } from '@/store/session'
import type { ViewProps } from '../viewTypes'
import { FEED_FILTERS, applyFeedFilters, buildFeed, groupByDay, relativeTime, type FeedEvent, type FeedFilter, type FeedKind } from './activity/feed'

/** Tasks whose comments are fetched at first; "Load more" adds the same amount. */
const COMMENT_WINDOW = 20
const EVERYONE = '__everyone__'

const KIND_ICON: Partial<Record<FeedKind, ReactNode>> = {
  created: <CirclePlus className="size-4 text-brand" />,
  completed: <CircleCheck className="size-4 text-success-fg" />,
  completion: <CircleCheck className="size-4 text-success-fg" />,
  status: <ArrowRightLeft className="size-4 text-info-fg" />,
  change: <Pencil className="size-4 text-text-2" />,
  modified: <Pencil className="size-4 text-text-2" />,
  due_moved: <CalendarClock className="size-4 text-warning-fg" />,
  meeting_note: <ClipboardList className="size-4 text-brand" />,
}

export default function ActivityView({ tasks, project, isLoading, error, onOpenTask, refetch }: ViewProps) {
  const today = todayFn()
  const canEdit = useCanEdit()
  const ready = useSessionReady()
  const users = useUserMap()
  const [filter, setFilter] = useState<FeedFilter>('all')
  const [person, setPerson] = useState<string>(EVERYONE)
  const [limit, setLimit] = useState(COMMENT_WINDOW)

  const names = useMemo(() => tasks.map((t) => t.name), [tasks])
  const versionsQ = useVersionsFor(names, { enabled: canEdit })
  const historyQ = useAssignmentHistory(names, { enabled: canEdit })

  // Comments: only for the most recently updated tasks (bounded request count).
  const windowTasks = useMemo(() => [...tasks].sort((a, b) => (a.modified < b.modified ? 1 : a.modified > b.modified ? -1 : 0)).slice(0, limit), [tasks, limit])
  const commentsQ = useQueries({
    queries: windowTasks.map((t) => ({
      queryKey: keys.comments.list(t.name),
      queryFn: () => getAdapter().comments.list(t.name),
      enabled: ready,
      staleTime: 10_000,
    })),
    combine: (results) => ({
      pending: results.filter((r) => r.isPending).length,
      data: results.map((r) => r.data),
    }),
  })
  const comments = useMemo(() => {
    const out: Record<string, Comment[]> = {}
    windowTasks.forEach((t, i) => {
      const list = commentsQ.data[i]
      if (list) out[t.name] = list
    })
    return out
  }, [windowTasks, commentsQ.data])

  const nameOf = useMemo(() => (id: string) => users.get(id)?.full_name ?? project?.users.find((u) => u.user === id)?.full_name ?? id, [users, project])
  const feed = useMemo(() => buildFeed(tasks, { versions: versionsQ.data, comments, history: historyQ.data, nameOf }), [tasks, versionsQ.data, comments, historyQ.data, nameOf])
  const people = useMemo(() => {
    const ids = [...new Set(feed.map((e) => e.actor).filter((a): a is string => !!a))]
    return ids.map((id) => ({ value: id, label: nameOf(id) })).sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
  }, [feed, nameOf])
  const visible = useMemo(() => applyFeedFilters(feed, filter, person === EVERYONE ? null : person), [feed, filter, person])
  const days = useMemo(() => groupByDay(visible, today), [visible, today])

  // ---- states
  if (!project) {
    return <EmptyState icon={Activity} title="Activity needs a project" description="Open a project to see its activity feed." className="min-h-0 flex-1" data-testid="activity-view-no-project" />
  }
  if (isLoading && tasks.length === 0) {
    return (
      <div className="min-h-0 flex-1" data-testid="activity-view-loading">
        <SkeletonRows rows={8} columns={2} rowHeight={48} className="px-2" />
      </div>
    )
  }
  if (error && tasks.length === 0) {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Activity could not load"
        description={errorMessage(error)}
        action={refetch ? <Button onClick={() => refetch()}>Try again</Button> : undefined}
        className="min-h-0 flex-1"
        data-testid="activity-view-error"
      />
    )
  }
  if (tasks.length === 0) {
    return <EmptyState icon={Activity} title="No activity yet" description="Activity appears here once the project has tasks." className="min-h-0 flex-1" data-testid="activity-view-empty" />
  }

  const remaining = Math.max(0, tasks.length - windowTasks.length)
  const windowNote = `Comments from the ${Math.min(limit, tasks.length)} most recently updated ${pluralize(Math.min(limit, tasks.length), 'task', 'tasks', { withCount: false })}`

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="activity-view">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-2" data-testid="activity-filters">
        <SegmentedControl options={FEED_FILTERS.map((f) => ({ value: f.value, label: f.label }))} value={filter} onValueChange={setFilter} aria-label="Filter activity" data-testid="activity-filter" />
        <Select
          value={person}
          onValueChange={setPerson}
          options={[{ value: EVERYONE, label: 'Everyone' }, ...people]}
          size="sm"
          className="w-48"
          aria-label="Filter by person"
          data-testid="activity-person"
        />
        <span className="ml-auto inline-flex items-center gap-2 text-xs text-text-3">
          {commentsQ.pending > 0 && <Spinner size="xs" label="Loading comments" />}
          <span className="hidden sm:inline">{windowNote}</span>
          {!canEdit && <span className="hidden lg:inline">· field history is visible to Project Managers</span>}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto" role="feed" aria-busy={commentsQ.pending > 0}>
        {visible.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Nothing matches"
            description="No activity for this filter yet."
            action={
              <Button
                onClick={() => {
                  setFilter('all')
                  setPerson(EVERYONE)
                }}
              >
                Clear filters
              </Button>
            }
            size="sm"
            className="py-16"
            data-testid="activity-view-no-match"
          />
        ) : (
          <div className="mx-auto w-full max-w-[960px] px-2 pb-6">
            {days.map((day) => (
              <section key={day.date} aria-label={day.label} data-testid="activity-day">
                <h2 className="sticky top-0 z-10 bg-bg px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-text-3">
                  {day.label} <span className="ml-1 font-medium normal-case tracking-normal text-text-3">· {day.events.length}</span>
                </h2>
                <ol className="flex flex-col">
                  {day.events.map((e) => (
                    <FeedRow key={e.id} event={e} nameOf={nameOf} image={e.actor ? (users.get(e.actor)?.user_image ?? null) : null} onOpen={onOpenTask} today={today} />
                  ))}
                </ol>
              </section>
            ))}
            {remaining > 0 && (
              <div className="flex items-center justify-center gap-3 py-5 text-sm text-text-3">
                <Button variant="secondary" onClick={() => setLimit((l) => l + COMMENT_WINDOW)} loading={commentsQ.pending > 0} data-testid="activity-load-more">
                  Load comments for {Math.min(COMMENT_WINDOW, remaining)} more {pluralize(Math.min(COMMENT_WINDOW, remaining), 'task', 'tasks', { withCount: false })}
                </Button>
                <span>{pluralize(remaining, 'task')} not scanned yet</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

interface FeedRowProps {
  event: FeedEvent
  nameOf: (id: string) => string
  image: string | null
  onOpen: (name: string) => void
  today: string
}

function FeedRow({ event, nameOf, image, onOpen, today }: FeedRowProps) {
  const actor = event.actor ? nameOf(event.actor) : (event.actorName ?? 'Someone')
  const icon = KIND_ICON[event.kind]
  return (
    <li className={cn('group/row flex gap-3 rounded-card px-3 py-2 hover:bg-bg-hover', event.kind !== 'comment' && 'text-text-2')} data-testid="activity-row" data-kind={event.kind}>
      {icon ? (
        <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-bg-subtle">{icon}</span>
      ) : (
        <Avatar name={actor} seed={event.actor ?? actor} src={image} size="sm" className="mt-0.5" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-1.5 text-sm leading-5">
          <span className="font-semibold text-text">{actor}</span>
          <span>{event.summary}</span>
          <span className="text-text-3" aria-hidden="true">
            ·
          </span>
          <button type="button" onClick={() => onOpen(event.task.name)} className="max-w-full truncate font-medium text-brand hover:underline" data-testid="activity-task-link">
            {event.task.subject}
          </button>
        </div>
        {event.detail && <p className="mt-0.5 text-xs text-text-2">{event.detail}</p>}
        {event.html && <div className="rich-text mt-1 line-clamp-4 text-sm text-text" dangerouslySetInnerHTML={{ __html: sanitize(event.html) }} />}
      </div>
      <time className="shrink-0 pt-0.5 text-xs tnum text-text-3" dateTime={event.at} title={formatDateSmart(event.at, today)}>
        {relativeTime(event.at)}
      </time>
    </li>
  )
}
