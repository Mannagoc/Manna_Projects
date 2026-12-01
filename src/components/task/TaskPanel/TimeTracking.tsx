/**
 * TimeTracking — the task's time entries (date, person, hours, note; newest
 * first) with the total, a "Log time" form (hours, date, note) that writes a
 * Timesheet row, and remove for one's own Draft rows (editors: any Draft row).
 * Members may log time too (ARCHITECTURE §6 Time tracking).
 *
 * Props: `task`, `entries`, `users`, `me` (user id), `canEdit`.
 */
import { Clock, Plus, Trash } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import type { AppUser, Task, TimeEntry } from '@/domain/types'
import { formatDateSmart, today as todayFn } from '@/domain/dates'
import { formatHours } from '@/domain/format'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { Button, IconButton, inputBaseClass } from '@/components/ui'
import { DatePicker } from '@/components/pickers'
import { useAddTimeEntry, useRemoveTimeEntry } from '@/queries/mutations'

export interface TimeTrackingProps {
  task: Task
  entries: TimeEntry[]
  users: Map<string, AppUser>
  me: string | null
  canEdit: boolean
}

export function TimeTracking({ task, entries, users, me, canEdit }: TimeTrackingProps) {
  const add = useAddTimeEntry()
  const remove = useRemoveTimeEntry()
  const [open, setOpen] = useState(false)
  const [hours, setHours] = useState('')
  const [date, setDate] = useState<string>(todayFn())
  const [note, setNote] = useState('')
  const sorted = useMemo(() => [...entries].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)), [entries])
  const total = useMemo(() => entries.reduce((s, e) => s + (e.hours || 0), 0), [entries])
  const closed = task.status === 'Completed' || task.status === 'Cancelled'

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const h = Number(hours)
    if (!Number.isFinite(h) || h <= 0) {
      toast.error('Enter the hours to log')
      return
    }
    add.mutate(
      { task: task.name, project: task.project, hours: Math.round(h * 100) / 100, date, description: note.trim() || null },
      {
        onSuccess: () => {
          toast.success(`Logged ${formatHours(h)}`)
          setHours('')
          setNote('')
          setOpen(false)
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    )
  }

  const canRemove = (entry: TimeEntry) => !entry.name.startsWith('tmp-') && (entry.docstatus ?? 0) === 0 && (canEdit || entry.user === me)

  return (
    <section className="mt-6" data-testid="task-time">
      <div className="mb-1 flex items-center gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-text">
          <Clock className="size-4 text-text-3" aria-hidden="true" /> Time tracked
          <span className="text-xs font-normal tnum text-text-3">{total > 0 ? formatHours(total) : '—'}</span>
        </h2>
        {!open && (
          <Button size="xs" variant="ghost" leftIcon={<Plus />} onClick={() => setOpen(true)} disabled={closed} data-testid="log-time">
            Log time
          </Button>
        )}
      </div>
      {open && (
        <form onSubmit={submit} className="mb-2 flex flex-wrap items-center gap-2 rounded-control border border-border bg-bg-subtle p-2" data-testid="log-time-form">
          <input
            type="number"
            min={0.25}
            step={0.25}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            placeholder="Hours"
            aria-label="Hours"
            className={cn(inputBaseClass, 'h-8 w-24 px-2 text-sm')}
            autoFocus
          />
          <DatePicker value={date} onChange={(d) => setDate(d ? d.slice(0, 10) : todayFn())} withTime={false} label="Date" size="sm" />
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you do? (optional)" aria-label="Note" className={cn(inputBaseClass, 'h-8 min-w-[160px] flex-1 px-2 text-sm')} />
          <Button size="xs" variant="primary" type="submit" loading={add.isPending}>
            Save
          </Button>
          <Button size="xs" variant="ghost" type="button" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </form>
      )}
      {sorted.length === 0 ? (
        <p className="text-sm text-text-3">No time logged yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-control border border-border">
          {sorted.map((e) => (
            <li key={e.row} className="flex items-center gap-3 px-2 py-1.5 text-sm">
              <span className="w-16 shrink-0 tnum text-text-2">{formatDateSmart(e.date, undefined, false)}</span>
              <span className="min-w-0 flex-1 truncate text-text">
                {users.get(e.user)?.full_name ?? e.user}
                {e.description && <span className="text-text-3"> · {e.description}</span>}
              </span>
              <span className="shrink-0 font-medium tnum text-text">{formatHours(e.hours)}</span>
              {e.docstatus === 1 && <span className="shrink-0 text-2xs uppercase text-text-3">submitted</span>}
              {canRemove(e) && (
                <IconButton
                  label="Remove time entry"
                  icon={<Trash />}
                  size="xs"
                  disabled={remove.isPending}
                  onClick={() =>
                    remove.mutate(
                      { id: e.row, task: task.name },
                      {
                        onSuccess: () => toast('Time entry removed'),
                        onError: (err) => toast.error(errorMessage(err)),
                      },
                    )
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default TimeTracking
