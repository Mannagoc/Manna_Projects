/**
 * InboxPage — Notification Log rows (ARCHITECTURE §7 Inbox): unread rows are
 * bold with a dot; clicking a row marks it read and opens the referenced
 * task in the route-aware modal (`?task=`), or the project page; per-row
 * "Mark as read" and "Mark all read". All / Unread filter, day sections.
 *
 * Props: none (route element).
 */
import { AtSign, Bell, CheckCheck, CircleAlert, FolderKanban, Inbox, MailCheck, Share2, UserPlus } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AppNotification } from '@/domain/types'
import { addDays, dateOnly, formatDateSmart, formatDateTime, startOfWeek, today as todayFn } from '@/domain/dates'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { htmlToText } from '@/lib/html'
import { Avatar, Badge, Button, EmptyState, IconButton, SegmentedControl, SkeletonRows } from '@/components/ui'
import { Topbar } from '@/components/layout/Topbar'
import { useTaskModal } from '@/components/task/useTaskModal'
import { useMarkAllRead, useMarkRead } from '@/queries/mutations'
import { useNotifications } from '@/queries/useNotifications'
import { useUserMap } from '@/queries/useUsers'

type Filter = 'all' | 'unread'

const TYPE_ICON: Record<string, ReactNode> = {
  Assignment: <UserPlus />,
  Mention: <AtSign />,
  Share: <Share2 />,
  Alert: <Bell />,
}

function sectionOf(creation: string, today: string): string {
  const d = dateOnly(creation) ?? ''
  if (d === today) return 'Today'
  if (d === addDays(today, -1)) return 'Yesterday'
  if (d >= startOfWeek(today)) return 'Earlier this week'
  return 'Older'
}

export default function InboxPage() {
  const { data, isLoading, error, refetch } = useNotifications()
  const markRead = useMarkRead()
  const markAll = useMarkAllRead()
  const userMap = useUserMap()
  const { open: openTask } = useTaskModal()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<Filter>('all')
  const today = todayFn()

  const list = useMemo(() => [...(data ?? [])].sort((a, b) => (a.creation < b.creation ? 1 : -1)), [data])
  const unread = list.filter((n) => !n.read).length
  const shown = filter === 'unread' ? list.filter((n) => !n.read) : list
  const sections = useMemo(() => {
    const out: Array<{ label: string; items: AppNotification[] }> = []
    for (const n of shown) {
      const label = sectionOf(n.creation, today)
      const last = out[out.length - 1]
      if (last && last.label === label) last.items.push(n)
      else out.push({ label, items: [n] })
    }
    return out
  }, [shown, today])

  const onOpen = (n: AppNotification) => {
    if (!n.read) markRead.mutate({ id: n.name })
    if (n.document_type === 'Task' && n.document_name) openTask(n.document_name)
    else if (n.document_type === 'Project' && n.document_name) navigate(`/project/${encodeURIComponent(n.document_name)}`)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="inbox-page">
      <Topbar
        breadcrumb={[{ label: 'Inbox', icon: <Inbox /> }]}
        showBell={false}
        actions={
          <Button size="sm" variant="ghost" leftIcon={<CheckCheck />} disabled={unread === 0 || markAll.isPending} onClick={() => markAll.mutate()} data-testid="mark-all-read">
            Mark all read
          </Button>
        }
      />
      <div className="flex h-11 shrink-0 items-center gap-3 border-b border-border px-4">
        <SegmentedControl<Filter>
          aria-label="Show"
          value={filter}
          onValueChange={setFilter}
          options={[
            { value: 'all', label: `All${list.length ? ` · ${list.length}` : ''}` },
            { value: 'unread', label: `Unread${unread ? ` · ${unread}` : ''}` },
          ]}
        />
        <span className="text-sm text-text-3">{unread === 0 ? 'You are all caught up.' : `${unread} unread notification${unread === 1 ? '' : 's'}`}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[960px] px-4 py-4">
          {isLoading && !data ? (
            <SkeletonRows rows={8} columns={1} rowHeight={56} />
          ) : error && !data ? (
            <EmptyState icon={CircleAlert} title="Notifications could not load" description={errorMessage(error)} action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : shown.length === 0 ? (
            <EmptyState
              icon={filter === 'unread' ? MailCheck : Inbox}
              title={filter === 'unread' ? 'No unread notifications' : 'Your inbox is empty'}
              description={filter === 'unread' ? 'Everything has been read.' : 'Assignments and @mentions appear here.'}
              data-testid="inbox-empty"
            />
          ) : (
            sections.map((section) => (
              <section key={section.label} className="mb-5" aria-label={section.label}>
                <h2 className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-text-3">{section.label}</h2>
                <ul className="overflow-hidden rounded-card border border-border bg-bg-elevated shadow-card">
                  {section.items.map((n) => {
                    const from = n.from_user ? userMap.get(n.from_user) : undefined
                    const fromName = from?.full_name ?? n.from_user ?? 'System'
                    const clickable = !!n.document_name && (n.document_type === 'Task' || n.document_type === 'Project')
                    return (
                      <li key={n.name} className="group/n relative border-b border-border last:border-b-0" data-testid={`notification-${n.name}`} data-unread={n.read ? undefined : 'true'}>
                        <button
                          type="button"
                          onClick={() => onOpen(n)}
                          className={cn('flex w-full items-start gap-3 px-3 py-2.5 pr-12 text-left outline-none transition-colors hover:bg-bg-hover focus-visible:bg-bg-hover', !n.read && 'bg-brand-soft/35', !clickable && 'cursor-default')}
                        >
                          <span className={cn('mt-3 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand')} aria-label={n.read ? undefined : 'Unread'} />
                          <Avatar name={fromName} seed={n.from_user ?? 'system'} src={from?.user_image} size="md" />
                          <span className="min-w-0 flex-1">
                            <span className={cn('block text-base leading-5', n.read ? 'text-text-2' : 'font-semibold text-text')}>{htmlToText(n.subject)}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-3">
                              <Badge variant={n.type === 'Mention' ? 'brand' : n.type === 'Assignment' ? 'info' : 'neutral'} size="xs" icon={TYPE_ICON[n.type] ?? <Bell />}>
                                {n.type}
                              </Badge>
                              {n.document_name && (
                                <span className="inline-flex items-center gap-1">
                                  {n.document_type === 'Project' ? <FolderKanban className="size-3" aria-hidden="true" /> : null}
                                  <span className="tnum">{n.document_name}</span>
                                </span>
                              )}
                              <span title={formatDateTime(n.creation, 'd MMM yyyy, HH:mm')}>{formatDateSmart(n.creation, today)}</span>
                            </span>
                          </span>
                        </button>
                        {!n.read && (
                          <IconButton
                            label="Mark as read"
                            icon={<CheckCheck />}
                            size="xs"
                            className="absolute right-3 top-3 opacity-0 transition-opacity group-hover/n:opacity-100 focus-visible:opacity-100"
                            onClick={() => markRead.mutate({ id: n.name })}
                            data-testid="mark-read"
                          />
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
