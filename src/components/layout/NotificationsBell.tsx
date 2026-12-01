/**
 * NotificationsBell — unread count badge + popover with the latest
 * notifications; click opens the referenced task; "Mark all read".
 * Props: `className?`.
 */
import { Bell, CheckCheck } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatDateSmart } from '@/domain/dates'
import { cn } from '@/lib/cn'
import { htmlToText } from '@/lib/html'
import { Button, IconButton, Popover, PopoverContent, PopoverTrigger } from '@/components/ui'
import { useMarkAllRead, useMarkRead } from '@/queries/mutations'
import { useNotifications } from '@/queries/useNotifications'

export interface NotificationsBellProps {
  className?: string
}

export function NotificationsBell({ className }: NotificationsBellProps) {
  const { data } = useNotifications()
  const list = data ?? []
  const unread = list.filter((n) => !n.read).length
  const markRead = useMarkRead()
  const markAll = useMarkAllRead()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <span className={cn('relative inline-flex', className)}>
          <IconButton label={unread > 0 ? `Notifications (${unread} unread)` : 'Notifications'} icon={<Bell />} tooltip={!open} data-testid="notifications-bell" />
          {unread > 0 && (
            <span className="pointer-events-none absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-2xs font-semibold leading-none text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </span>
      </PopoverTrigger>
      <PopoverContent align="end" unpadded className="w-[360px]">
        <div className="flex h-10 items-center justify-between border-b border-border px-3">
          <p className="text-sm font-semibold">Notifications</p>
          <div className="flex items-center gap-1">
            <Button size="xs" variant="ghost" leftIcon={<CheckCheck />} disabled={unread === 0} onClick={() => markAll.mutate()}>
              Mark all read
            </Button>
          </div>
        </div>
        <ul className="max-h-[380px] overflow-y-auto py-1">
          {list.length === 0 && <li className="px-3 py-8 text-center text-sm text-text-3">You are all caught up.</li>}
          {list.slice(0, 15).map((n) => (
            <li key={n.name}>
              <button
                type="button"
                className={cn('flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-bg-hover', !n.read && 'bg-brand-soft/40')}
                onClick={() => {
                  if (!n.read) markRead.mutate({ id: n.name })
                  setOpen(false)
                  if (n.document_type === 'Task' && n.document_name) navigate(`/task/${encodeURIComponent(n.document_name)}`)
                  else navigate('/inbox')
                }}
              >
                <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand')} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate text-sm', n.read ? 'text-text-2' : 'font-medium text-text')}>{htmlToText(n.subject)}</span>
                  <span className="block text-xs text-text-3">
                    {n.type} · {formatDateSmart(n.creation)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="border-t border-border p-1.5">
          <Button
            size="xs"
            variant="ghost"
            fullWidth
            onClick={() => {
              setOpen(false)
              navigate('/inbox')
            }}
          >
            Open Inbox
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export default NotificationsBell
