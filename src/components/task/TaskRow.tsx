/**
 * TaskRow — one 36px ClickUp list row: hover checkbox, status dot/pill, title
 * (click opens the task), subtask chevron + count, then the visible columns
 * (assignees, due, priority, tags, estimate, tracked, progress, project …)
 * rendered with the pickers (inline editing for editors, static for members),
 * hover actions (open, copy link, delete).
 *
 * Props: `task`, `columns` (visible keys, see TASK_COLUMNS), `onOpen(name)`,
 * `users: Map<id, AppUser>`, `today`, `actions` (from `useTaskActions()`),
 * `depth?`, `childCount?`, `expanded?`, `onToggleExpand?()`, `projects?`,
 * `members?` (project members first in the assignee picker), `selected?`,
 * `onSelectChange?(bool)`, `showCheckbox?` (default true), `trackedHours?`,
 * `className?`.
 */
import { ChevronRight, Diamond, Link2, Maximize2, Trash } from 'lucide-react'
import { memo, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import type { AppUser, Project, Task } from '@/domain/types'
import { COLUMN_BY_KEY } from '@/domain/constants'
import { dateOnly, formatDateSmart } from '@/domain/dates'
import { isDueToday, isOverdue } from '@/domain/deadlines'
import { formatHours } from '@/domain/format'
import { cn } from '@/lib/cn'
import { Checkbox, IconButton, Tooltip } from '@/components/ui'
import { AssigneePicker, DatePicker, EstimatePicker, PriorityPicker, ProgressPicker, StatusPicker, TagPicker } from '@/components/pickers'
import type { TaskActions } from './useTaskActions'

export interface TaskRowProps {
  task: Task
  columns: readonly string[]
  onOpen: (name: string) => void
  users: Map<string, AppUser>
  today: string
  actions: TaskActions
  depth?: number
  childCount?: number
  expanded?: boolean
  onToggleExpand?: () => void
  projects?: Project[]
  members?: string[]
  selected?: boolean
  onSelectChange?: (selected: boolean) => void
  showCheckbox?: boolean
  trackedHours?: number
  className?: string
}

export const ROW_INDENT = 24

function cellStyle(key: string): CSSProperties {
  const def = COLUMN_BY_KEY[key]
  const width = def?.width ?? 120
  return { width, minWidth: def?.minWidth ?? 80, flex: `0 0 ${width}px` }
}

function TaskRowInner({
  task,
  columns,
  onOpen,
  users,
  today,
  actions,
  depth = 0,
  childCount = 0,
  expanded = false,
  onToggleExpand,
  projects,
  members,
  selected = false,
  onSelectChange,
  showCheckbox = true,
  trackedHours,
  className,
}: TaskRowProps) {
  const { canEdit } = actions
  const closed = task.status === 'Completed' || task.status === 'Cancelled'
  const overdue = isOverdue(task, today)
  const dueToday = isDueToday(task, today)
  const projectName = projects?.find((p) => p.name === task.project)?.project_name ?? task.project ?? ''
  // Explicit minimum (Name min + column widths) so long titles truncate instead of widening the row.
  const rowMinWidth = (COLUMN_BY_KEY.subject?.minWidth ?? 220) + columns.reduce((sum, key) => sum + (COLUMN_BY_KEY[key]?.width ?? 120), 0)

  const open = () => onOpen(task.name)
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter') {
      e.preventDefault()
      open()
    } else if (e.key === ' ' && onSelectChange) {
      e.preventDefault()
      onSelectChange(!selected)
    } else if (e.key === 'ArrowRight' && childCount > 0 && !expanded) {
      e.preventDefault()
      onToggleExpand?.()
    } else if (e.key === 'ArrowLeft' && childCount > 0 && expanded) {
      e.preventDefault()
      onToggleExpand?.()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-task-row]'))
      const i = rows.indexOf(e.currentTarget)
      const next = rows[e.key === 'ArrowDown' ? i + 1 : i - 1]
      next?.focus()
    }
  }

  const cell = (key: string): ReactNode => {
    switch (key) {
      case 'status':
        return <StatusPicker value={task.status} onChange={(s) => actions.setStatus(task, s)} readOnly={!canEdit} size="xs" />
      case 'assignees':
        return <AssigneePicker value={task.assignees} onChange={(v) => actions.setAssignees(task, v)} readOnly={!canEdit || closed} users={[...users.values()]} members={members} size="xs" />
      case 'exp_end_date':
        return <DatePicker value={task.exp_end_date} onChange={(d) => actions.setDue(task, d)} readOnly={!canEdit} overdue={overdue} dueToday={dueToday} size="xs" placeholder="" />
      case 'exp_start_date':
        return <DatePicker value={task.exp_start_date} onChange={(d) => actions.setStart(task, d)} readOnly={!canEdit} label="Start date" size="xs" placeholder="" />
      case 'priority':
        return <PriorityPicker value={task.priority} onChange={(p) => actions.setPriority(task, p)} readOnly={!canEdit} size="xs" />
      case 'tags':
        return <TagPicker value={task.tags} onChange={(t) => actions.setTags(task, t)} readOnly={!canEdit} size="xs" />
      case 'expected_time':
        return <EstimatePicker value={task.expected_time} onChange={(h) => actions.setEstimate(task, h)} readOnly={!canEdit} size="xs" placeholder="" />
      case 'tracked': {
        const h = trackedHours ?? task.actual_time
        return <span className="px-1 text-xs tnum text-text-2">{h > 0 ? formatHours(h) : ''}</span>
      }
      case 'progress':
        return <ProgressPicker value={task.progress} onChange={(p) => actions.setProgress(task, p)} readOnly={!canEdit || closed} size="xs" />
      case 'project':
        return (
          <span className="inline-flex min-w-0 items-center gap-1.5 px-1 text-xs text-text-2">
            {task.project && <span className="size-2 shrink-0 rounded-sm" style={{ backgroundColor: `var(--color-brand)` }} aria-hidden="true" />}
            <span className="truncate">{projectName}</span>
          </span>
        )
      case 'completed_on':
        return <span className="px-1 text-xs tnum text-text-2">{task.completed_on ? formatDateSmart(task.completed_on, today, false) : ''}</span>
      case 'creation':
      case 'modified':
        return <span className="px-1 text-xs tnum text-text-2">{formatDateSmart(dateOnly(task[key]), today, false)}</span>
      case 'type':
        return <span className="truncate px-1 text-xs text-text-2">{task.type ?? ''}</span>
      case 'is_milestone':
        return task.is_milestone ? <Diamond className="size-3.5 text-brand" aria-label="Milestone" /> : null
      case 'parent_task':
        return <span className="truncate px-1 text-xs text-text-2">{task.parent_task ?? ''}</span>
      case 'name':
        return <span className="truncate px-1 text-xs tnum text-text-3">{task.name}</span>
      default:
        return null
    }
  }

  return (
    <div
      role="row"
      tabIndex={0}
      data-task-row={task.name}
      data-selected={selected ? 'true' : undefined}
      onKeyDown={onKeyDown}
      className={cn(
        'row-hover group/row flex h-row w-full items-center border-b border-border text-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
        closed && 'opacity-70',
        className,
      )}
      style={{ minWidth: rowMinWidth }}
      data-testid={`task-row-${task.name}`}
    >
      {/* Leading: checkbox + status dot + title */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 pr-3" style={{ paddingLeft: 8 + depth * ROW_INDENT, minWidth: COLUMN_BY_KEY.subject?.minWidth ?? 220 }}>
        {showCheckbox ? (
          <span className={cn('inline-flex size-5 shrink-0 items-center justify-center', !selected && 'opacity-0 group-hover/row:opacity-100 focus-within:opacity-100')}>
            <Checkbox checked={selected} onCheckedChange={(c) => onSelectChange?.(c)} aria-label={`Select ${task.subject}`} />
          </span>
        ) : (
          <span className="inline-block w-1" />
        )}
        <StatusPicker value={task.status} onChange={(s) => actions.setStatus(task, s)} readOnly={!canEdit} variant="dot" showLabel={false} size="xs" />
        <button
          type="button"
          onClick={open}
          className={cn('min-w-0 truncate rounded-sm text-left font-medium text-text outline-none hover:underline focus-visible:outline-2 focus-visible:outline-brand', closed && 'line-through decoration-text-3')}
          title={task.subject}
          data-testid="task-row-title"
        >
          {task.subject}
        </button>
        {task.is_milestone && (
          <Tooltip content="Milestone">
            <Diamond className="size-3.5 shrink-0 text-brand" />
          </Tooltip>
        )}
        {childCount > 0 && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={`${expanded ? 'Hide' : 'Show'} ${childCount} subtasks`}
            onClick={onToggleExpand}
            className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded-sm border border-border px-1 text-2xs text-text-2 hover:bg-bg-hover"
            data-testid="subtask-toggle"
          >
            <ChevronRight className={cn('size-3 transition-transform', expanded && 'rotate-90')} />
            {childCount}
          </button>
        )}
        <span className="ml-auto hidden shrink-0 items-center gap-0.5 group-hover/row:inline-flex group-focus-within/row:inline-flex" data-no-print>
          <IconButton label="Open task" icon={<Maximize2 />} size="xs" onClick={open} />
          <IconButton label="Copy link" icon={<Link2 />} size="xs" onClick={() => actions.copyLink(task)} />
          {canEdit && <IconButton label="Delete task" icon={<Trash />} size="xs" onClick={() => void actions.remove(task)} className="hover:text-danger-fg" />}
        </span>
      </div>
      {columns.map((key) => (
        <div key={key} role="cell" className={cn('flex items-center overflow-hidden px-1', COLUMN_BY_KEY[key]?.align === 'right' && 'justify-end', COLUMN_BY_KEY[key]?.align === 'center' && 'justify-center')} style={cellStyle(key)}>
          {cell(key)}
        </div>
      ))}
    </div>
  )
}

export const TaskRow = memo(TaskRowInner)
export default TaskRow
