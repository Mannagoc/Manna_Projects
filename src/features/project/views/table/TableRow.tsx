/**
 * TableRow — one 36px spreadsheet row: optional checkbox cell, the Name cell
 * (status dot, title button that opens the task, hover pencil → InlineEdit
 * rename for editors, subtask chevron, milestone diamond) and one bordered
 * cell per visible column rendered with the pickers (inline editing for
 * editors, static chips for members). Column widths come from the table
 * layout so cells line up with the resizable header.
 *
 * Props: `task`, `columns` (visible keys in order), `widths` (key → px),
 * `onOpen(name)`, `users`, `today`, `actions`, `showCheckbox`, `selected`,
 * `onSelectChange?`, `members?`, `projectName`, `parentSubject?`,
 * `trackedHours?`, `depth`, `childCount`, `expanded`, `onToggleExpand?`.
 */
import { ChevronRight, Diamond, Maximize2, Pencil } from 'lucide-react'
import { memo, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { AppUser, Task } from '@/domain/types'
import { COLUMN_BY_KEY, isClosedStatus } from '@/domain/constants'
import { dateOnly, formatDateSmart } from '@/domain/dates'
import { isDueToday, isOverdue } from '@/domain/deadlines'
import { formatHours } from '@/domain/format'
import { cn } from '@/lib/cn'
import { Checkbox, IconButton, InlineEdit } from '@/components/ui'
import { AssigneePicker, DatePicker, EstimatePicker, PriorityPicker, ProgressPicker, ProjectDot, StatusPicker, TagPicker } from '@/components/pickers'
import type { TaskActions } from '@/components/task/useTaskActions'
import { CHECKBOX_CELL_WIDTH, LEAD_CELL_WIDTH, SUBJECT_KEY, SUBTASK_INDENT, TABLE_ROW_HEIGHT, cellStyle } from './tableColumns'

export interface TableRowProps {
  task: Task
  columns: readonly string[]
  widths: Readonly<Record<string, number>>
  onOpen: (name: string) => void
  users: Map<string, AppUser>
  today: string
  actions: TaskActions
  showCheckbox: boolean
  selected: boolean
  onSelectChange?: (selected: boolean) => void
  members?: string[]
  projectName: string
  parentSubject?: string
  trackedHours?: number
  depth: number
  childCount: number
  expanded: boolean
  onToggleExpand?: () => void
}

function TableRowInner({ task, columns, widths, onOpen, users, today, actions, showCheckbox, selected, onSelectChange, members, projectName, parentSubject, trackedHours, depth, childCount, expanded, onToggleExpand }: TableRowProps) {
  const { canEdit } = actions
  const closed = isClosedStatus(task.status)
  const overdue = isOverdue(task, today)
  const dueToday = isDueToday(task, today)
  const [renaming, setRenaming] = useState(false)

  const open = () => onOpen(task.name)
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter') {
      e.preventDefault()
      open()
    } else if (e.key === ' ' && onSelectChange) {
      e.preventDefault()
      onSelectChange(!selected)
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-task-row]'))
      const i = rows.indexOf(e.currentTarget)
      rows[e.key === 'ArrowDown' ? i + 1 : i - 1]?.focus()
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
            {task.project && <ProjectDot name={task.project} />}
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
        return (
          <span className="truncate px-1 text-xs text-text-2" title={task.parent_task ?? undefined}>
            {parentSubject ?? task.parent_task ?? ''}
          </span>
        )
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
      className={cn('row-hover group/row flex items-center border-b border-border text-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand', closed && 'opacity-70')}
      style={{ height: TABLE_ROW_HEIGHT }}
      data-testid="table-row"
    >
      {showCheckbox ? (
        <div role="cell" className="flex shrink-0 items-center justify-center" style={{ width: CHECKBOX_CELL_WIDTH, flex: `0 0 ${CHECKBOX_CELL_WIDTH}px` }}>
          <span className={cn('inline-flex size-5 items-center justify-center', !selected && 'opacity-0 group-hover/row:opacity-100 focus-within:opacity-100')}>
            <Checkbox checked={selected} onCheckedChange={(c) => onSelectChange?.(c)} aria-label={`Select ${task.subject}`} />
          </span>
        </div>
      ) : (
        <div role="cell" className="shrink-0" style={{ width: LEAD_CELL_WIDTH, flex: `0 0 ${LEAD_CELL_WIDTH}px` }} />
      )}
      <div role="cell" className="flex h-full min-w-0 items-center gap-1.5 pr-2" style={{ ...cellStyle(SUBJECT_KEY, widths), paddingLeft: 6 + depth * SUBTASK_INDENT }}>
        <StatusPicker value={task.status} onChange={(s) => actions.setStatus(task, s)} readOnly={!canEdit} variant="dot" showLabel={false} size="xs" />
        {renaming ? (
          <InlineEdit
            value={task.subject}
            editing
            onEditingChange={(on) => {
              if (!on) setRenaming(false)
            }}
            onSave={(next) => actions.rename(task, next)}
            label="Task name"
            className="min-w-0 flex-1"
            data-testid="table-rename"
          />
        ) : (
          <button
            type="button"
            onClick={open}
            className={cn('min-w-0 truncate rounded-sm text-left font-medium text-text outline-none hover:underline focus-visible:outline-2 focus-visible:outline-brand', closed && 'line-through decoration-text-3')}
            title={task.subject}
            data-testid="table-row-title"
          >
            {task.subject}
          </button>
        )}
        {task.is_milestone && <Diamond className="size-3.5 shrink-0 text-brand" aria-label="Milestone" />}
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
        {!renaming && (
          <span className="ml-auto hidden shrink-0 items-center gap-0.5 group-hover/row:inline-flex group-focus-within/row:inline-flex" data-no-print>
            {canEdit && <IconButton label="Rename" icon={<Pencil />} size="xs" onClick={() => setRenaming(true)} data-testid="table-rename-button" />}
            <IconButton label="Open task" icon={<Maximize2 />} size="xs" onClick={open} />
          </span>
        )}
      </div>
      {columns.map((key) => (
        <div
          key={key}
          role="cell"
          className={cn('flex h-full items-center overflow-hidden border-l border-border px-1', COLUMN_BY_KEY[key]?.align === 'right' && 'justify-end', COLUMN_BY_KEY[key]?.align === 'center' && 'justify-center')}
          style={cellStyle(key, widths)}
        >
          {cell(key)}
        </div>
      ))}
    </div>
  )
}

export const TableRow = memo(TableRowInner)
export default TableRow
