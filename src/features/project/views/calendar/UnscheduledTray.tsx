/**
 * UnscheduledTray — the calendar's right-hand panel listing open tasks
 * without a due date. Rows show the status dot, title (opens the task),
 * priority flag and assignees. Editors drag a row onto a calendar day
 * (FullCalendar external `Draggable`; the view's `drop` handler sets the due
 * date) or pick a date from the row's DatePicker. Members only read.
 *
 * Props: `tasks` (unscheduled), `users`, `canEdit`, `onOpen(name)`,
 * `onSetDue(task, due)`, `onClose()`.
 */
import { Draggable } from '@fullcalendar/interaction'
import { CalendarOff, GripVertical, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { AppUser, Task } from '@/domain/types'
import { cn } from '@/lib/cn'
import { statusColor } from '@/lib/colors'
import { IconButton } from '@/components/ui'
import { AssigneeStack, DatePicker, PriorityFlag } from '@/components/pickers'

export const TRAY_WIDTH = 260
/** Pointer travel before a tray row starts dragging (so clicks still open the task / picker). */
const DRAG_MIN_DISTANCE = 6

export interface UnscheduledTrayProps {
  tasks: Task[]
  users: Map<string, AppUser>
  canEdit: boolean
  onOpen: (name: string) => void
  onSetDue: (task: Task, due: string | null) => void
  onClose: () => void
}

export function UnscheduledTray({ tasks, users, canEdit, onOpen, onSetDue, onClose }: UnscheduledTrayProps) {
  const listRef = useRef<HTMLDivElement>(null)

  // External drag source: the calendar's `drop` callback reads `data-tray-task` off the dragged row.
  useEffect(() => {
    const el = listRef.current
    if (!canEdit || !el) return undefined
    const draggable = new Draggable(el, {
      itemSelector: '[data-tray-task]',
      minDistance: DRAG_MIN_DISTANCE,
      eventData: (item) => ({ title: item.getAttribute('data-title') ?? '', create: false }),
    })
    return () => draggable.destroy()
  }, [canEdit])

  return (
    <aside className="flex shrink-0 flex-col border-l border-border bg-bg-subtle" style={{ width: TRAY_WIDTH }} aria-label="Unscheduled tasks" data-testid="calendar-tray">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3">
        <CalendarOff className="size-3.5 text-text-3" aria-hidden="true" />
        <span className="text-xs font-semibold uppercase tracking-wide text-text-2">Unscheduled</span>
        <span className="text-xs tnum text-text-3" data-testid="calendar-tray-count">
          {tasks.length}
        </span>
        <IconButton label="Hide unscheduled tasks" icon={<X />} size="xs" onClick={onClose} className="ml-auto" />
      </header>
      <p className="px-3 py-2 text-xs text-text-3">{canEdit ? 'Drag a task onto a day, or pick a date.' : 'Open tasks without a due date.'}</p>
      <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-2" role="list">
        {tasks.map((task) => (
          <div
            key={task.name}
            role="listitem"
            data-tray-task={task.name}
            data-title={task.subject}
            className={cn('group/tray flex items-center gap-1.5 rounded-control border border-border bg-bg px-1.5 py-1 text-sm shadow-card', canEdit && 'cursor-grab active:cursor-grabbing')}
            data-testid="calendar-tray-task"
          >
            {canEdit && <GripVertical className="size-3.5 shrink-0 text-text-3" aria-hidden="true" />}
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: statusColor(task.status) }} aria-hidden="true" />
            <button type="button" onClick={() => onOpen(task.name)} className="min-w-0 flex-1 truncate rounded-sm text-left font-medium text-text outline-none hover:underline focus-visible:outline-2 focus-visible:outline-brand" title={task.subject}>
              {task.subject}
            </button>
            {task.priority && <PriorityFlag value={task.priority} className="size-3.5 shrink-0" />}
            {task.assignees.length > 0 && <AssigneeStack value={task.assignees} users={users} size="xs" max={2} />}
            {canEdit && <DatePicker value={null} onChange={(d) => onSetDue(task, d)} size="xs" placeholder="" label={`Set due date for ${task.subject}`} className="shrink-0" />}
          </div>
        ))}
        {tasks.length === 0 && <p className="rounded-control border border-dashed border-border px-3 py-4 text-center text-xs text-text-3">Every open task has a due date.</p>}
      </div>
    </aside>
  )
}

export default UnscheduledTray
