/**
 * BoardCard — one Kanban card: status dot + title, project pill (Everything
 * only), tag chips, assignees, due date (red when overdue, amber when due
 * today), subtask count + progress, estimate and the priority flag. It is a
 * `<button>` so Enter/Space open the task; dnd-kit listeners/attributes,
 * `ref` and `style` are spread onto it by the board.
 *
 * Props: `task`, `users` (id → AppUser), `today`, `project?` (shown as a
 * pill when given), `subtasks?` (from `subtaskProgress`), `onOpen?(name)`,
 * `overlay?` (drag preview look) + native button props.
 */
import { Calendar, Diamond, Hourglass, ListTree, UserRound } from 'lucide-react'
import type { ComponentProps } from 'react'
import type { AppUser, Project, Task } from '@/domain/types'
import { isClosedStatus } from '@/domain/constants'
import { formatDateSmart } from '@/domain/dates'
import { isDueToday, isOverdue } from '@/domain/deadlines'
import { formatHours } from '@/domain/format'
import { cn } from '@/lib/cn'
import { statusColor } from '@/lib/colors'
import { ProgressBar } from '@/components/ui'
import { AssigneeStack, PriorityFlag, ProjectDot, TagChips } from '@/components/pickers'
import type { SubtaskProgress } from './boardHelpers'

export interface BoardCardProps extends Omit<ComponentProps<'button'>, 'onClick'> {
  task: Task
  users: Map<string, AppUser>
  today: string
  project?: Project | null
  subtasks?: SubtaskProgress | null
  onOpen?: (name: string) => void
  overlay?: boolean
}

export function BoardCard({ task, users, today, project, subtasks, onOpen, overlay, className, ...rest }: BoardCardProps) {
  const closed = isClosedStatus(task.status)
  const overdue = isOverdue(task, today)
  const dueToday = isDueToday(task, today)
  const due = task.exp_end_date ? formatDateSmart(task.exp_end_date, today, false) : ''
  return (
    <button
      type="button"
      onClick={() => onOpen?.(task.name)}
      className={cn(
        'group/card flex w-full cursor-pointer flex-col gap-2 rounded-card border border-border bg-bg p-2.5 text-left text-sm shadow-card outline-none transition-[border-color,box-shadow] duration-100',
        'hover:border-border-strong hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand',
        closed && 'opacity-70',
        overlay && 'rotate-1 cursor-grabbing border-brand shadow-lg',
        className,
      )}
      title={task.subject}
      data-testid="board-card"
      data-task-card={task.name}
      {...rest}
    >
      {project && (
        <span className="inline-flex min-w-0 items-center gap-1.5 text-2xs font-medium text-text-2">
          <ProjectDot name={project.name} />
          <span className="truncate">{project.project_name}</span>
        </span>
      )}
      <span className="flex items-start gap-1.5">
        <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ backgroundColor: statusColor(task.status) }} aria-hidden="true" />
        <span className={cn('line-clamp-2 min-w-0 flex-1 font-medium leading-snug text-text', closed && 'line-through decoration-text-3')}>{task.subject}</span>
        {task.is_milestone && <Diamond className="mt-0.5 size-3.5 shrink-0 text-brand" aria-label="Milestone" />}
      </span>
      {task.tags.length > 0 && <TagChips value={task.tags} max={3} size="xs" />}
      <span className="flex min-w-0 items-center gap-2 text-xs text-text-2">
        {task.assignees.length > 0 ? (
          <AssigneeStack value={task.assignees} users={users} size="xs" max={3} />
        ) : (
          <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-dashed border-border-strong text-text-3" aria-label="Unassigned">
            <UserRound className="size-3" />
          </span>
        )}
        {due && (
          <span className={cn('inline-flex min-w-0 items-center gap-1 tnum', overdue ? 'font-medium text-danger-fg' : dueToday ? 'font-medium text-warning-fg' : 'text-text-2')} title={overdue ? 'Overdue' : dueToday ? 'Due today' : 'Due date'}>
            <Calendar className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{due}</span>
          </span>
        )}
        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5">
          {subtasks && (
            <span className="inline-flex items-center gap-0.5 tnum" title={`${subtasks.done} of ${subtasks.total} subtasks done`}>
              <ListTree className="size-3" aria-hidden="true" />
              {subtasks.done}/{subtasks.total}
            </span>
          )}
          {task.expected_time > 0 && (
            <span className="inline-flex items-center gap-0.5 tnum" title="Time estimate">
              <Hourglass className="size-3" aria-hidden="true" />
              {formatHours(task.expected_time)}
            </span>
          )}
          {task.priority && <PriorityFlag value={task.priority} className="size-3.5" />}
        </span>
      </span>
      {subtasks && <ProgressBar value={subtasks.percent} size="xs" label="Subtask progress" />}
    </button>
  )
}

export default BoardCard
