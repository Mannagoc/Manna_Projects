/**
 * ListView — the ClickUp list. Tasks (from the page, i.e. the queries layer)
 * run through domain/views (`applyViewPipeline` = applyFilters → search → Me
 * mode → closed → sortTasks, then `groupTasks`) using the scope's persisted
 * view state. Collapsible coloured group headers with counts, a sticky column
 * header (click to sort), 36px `TaskRow`s with subtask nesting, inline
 * editing through the pickers for editors (static chips for members), a
 * "+ Add task" row per group (editors), multi-select with a bulk bar, and
 * `VirtualList` for groups above `VIRTUALIZE_THRESHOLD` rows. Editors: `m`
 * assigns the selected (or focused) tasks to themselves.
 *
 * Props: `ViewProps` (scope, tasks, project, projects, isLoading, error,
 * onOpenTask, refetch). Default export is stable for ViewHost.
 */
import { ArrowDown, ArrowUp, CircleAlert, EyeOff, ListTodo, SearchX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { toast } from 'sonner'
import type { NewTask, SortBy, SubtasksMode, Task, TaskPriority, TaskStatus } from '@/domain/types'
import { COLUMN_BY_KEY, DEFAULT_PRIORITY, VIRTUALIZE_THRESHOLD, isClosedStatus } from '@/domain/constants'
import { addDays, endOfWeek, toDatetime, today as todayFn } from '@/domain/dates'
import { applyViewPipeline, groupTasks, type TaskGroup, type ViewContext } from '@/domain/views'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { useHotkey } from '@/lib/keyboard'
import { Button, EmptyState, SkeletonRows, VirtualList } from '@/components/ui'
import { DueReasonDialog } from '@/components/task/DueReasonDialog'
import { GroupHeader } from '@/components/task/GroupHeader'
import { TaskQuickAdd } from '@/components/task/TaskQuickAdd'
import { TaskRow } from '@/components/task/TaskRow'
import { useTaskActions } from '@/components/task/useTaskActions'
import { useCreateTask } from '@/queries/mutations'
import { useTimeEntries } from '@/queries/useTimesheets'
import { useUserMap, useUsers } from '@/queries/useUsers'
import { useCurrentUserId } from '@/store/session'
import { useSelection, useUi } from '@/store/ui'
import { useViewState } from '@/store/viewState'
import type { ViewProps } from '../viewTypes'
import { ListBulkBar } from './ListBulkBar'

const COLUMN_HEADER_HEIGHT = 32
const ROW_HEIGHT = 36
const VIRTUAL_MAX_HEIGHT = 720
const NO_NAMES: ReadonlySet<string> = new Set()

/** Column key → the sort it maps to (clicking a column header sorts by it). */
const SORT_FOR_COLUMN: Partial<Record<string, SortBy>> = {
  subject: 'subject',
  status: 'status',
  assignees: 'assignee',
  exp_end_date: 'due',
  exp_start_date: 'start',
  priority: 'priority',
  expected_time: 'estimate',
  progress: 'progress',
  creation: 'created',
  modified: 'modified',
}

/** Name minimum + every column's width (matches `TaskRow`). */
function rowMinWidth(columns: readonly string[]): number {
  return (COLUMN_BY_KEY.subject?.minWidth ?? 220) + columns.reduce((sum, key) => sum + (COLUMN_BY_KEY[key]?.width ?? 120), 0)
}

function cellStyle(key: string): CSSProperties {
  const def = COLUMN_BY_KEY[key]
  const width = def?.width ?? 120
  return { width, minWidth: def?.minWidth ?? 80, flex: `0 0 ${width}px` }
}

interface Row {
  task: Task
  depth: number
  childCount: number
  open: boolean
}

/** Roots of a group plus the descendants of every open parent (depth-first). */
function flattenGroup(group: TaskGroup, isOpen: (name: string) => boolean): Row[] {
  const rows: Row[] = []
  const seen = new Set<string>()
  const visit = (task: Task, depth: number) => {
    if (seen.has(task.name)) return
    seen.add(task.name)
    const kids = group.children[task.name] ?? []
    const open = kids.length > 0 && isOpen(task.name)
    rows.push({ task, depth, childCount: kids.length, open })
    if (open) for (const k of kids) visit(k, depth + 1)
  }
  for (const t of group.items) if ((group.depth[t.name] ?? 0) === 0) visit(t, 0)
  return rows
}

/**
 * Field presets for a task created from a group's "+ Add task" row.
 * `null` = this group gets no add row (closed statuses).
 */
function presetsFor(group: TaskGroup, today: string): Partial<NewTask> | null {
  const v = group.value
  switch (group.by) {
    case 'status':
      if (v && isClosedStatus(v as TaskStatus)) return null
      return { status: (v as TaskStatus | null) ?? 'Open' }
    case 'priority':
      return v ? { priority: v as TaskPriority } : {}
    case 'assignee':
      return v ? { assignees: [v] } : {}
    case 'dueDate': {
      const byBucket: Record<string, string> = {
        today,
        tomorrow: addDays(today, 1),
        this_week: endOfWeek(today),
        next_week: endOfWeek(addDays(endOfWeek(today), 1)),
      }
      const d = v ? byBucket[v] : undefined
      return d ? { exp_end_date: toDatetime(d) } : {}
    }
    case 'project':
      return v ? { project: v } : {}
    case 'tags':
      return v ? { tags: [v] } : {}
    default:
      return {}
  }
}

export default function ListView({ scope, tasks, project, projects, isLoading, error, onOpenTask, refetch }: ViewProps) {
  const { state, patch, setSort } = useViewState(scope)
  const me = useCurrentUserId()
  const { data: users } = useUsers()
  const userMap = useUserMap()
  const actions = useTaskActions()
  const { canEdit } = actions
  const create = useCreateTask()
  const today = todayFn()

  // ---- selection (ui store; cleared when the view unmounts or the scope changes)
  const selection = useSelection()
  const select = useUi((s) => s.select)
  const deselect = useUi((s) => s.deselect)
  const clearSelection = useUi((s) => s.clearSelection)
  useEffect(() => () => clearSelection(), [clearSelection, scope])
  const selectedSet = useMemo(() => new Set(selection), [selection])

  // `m` — assign the selected tasks (or the focused row) to me (KEYBOARD_SHORTCUTS, PM only)
  useHotkey(
    'm',
    () => {
      if (!me) return
      const focused = document.activeElement instanceof HTMLElement ? document.activeElement.closest('[data-task-row]')?.getAttribute('data-task-row') : null
      const targets = selection.length > 0 ? selection : focused ? [focused] : []
      const byName = new Map(tasks.map((t) => [t.name, t]))
      let assigned = 0
      for (const name of targets) {
        const t = byName.get(name)
        if (!t || isClosedStatus(t.status) || t.assignees.includes(me)) continue
        actions.setAssignees(t, [...t.assignees, me])
        assigned += 1
      }
      if (assigned > 0) toast.success(`Assigned ${assigned} task${assigned === 1 ? '' : 's'} to you`)
    },
    { enabled: canEdit, description: 'Assign selected task to me', group: 'List' },
  )

  // ---- collapsed groups / toggled parents (local UI state)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set())
  // Parents whose subtasks are flipped from the mode default; forgotten when the mode changes.
  const [toggledState, setToggledState] = useState<{ mode: SubtasksMode; names: Set<string> }>(() => ({ mode: state.subtasks, names: new Set() }))
  const toggled = toggledState.mode === state.subtasks ? toggledState.names : NO_NAMES
  const [addingIn, setAddingIn] = useState<string | null>(null)

  const isOpen = useCallback((name: string) => (state.subtasks === 'expanded' ? !toggled.has(name) : toggled.has(name)), [state.subtasks, toggled])
  const mode = state.subtasks
  const toggleParent = useCallback(
    (name: string) =>
      setToggledState((prev) => {
        const next = new Set(prev.mode === mode ? prev.names : NO_NAMES)
        if (next.has(name)) next.delete(name)
        else next.add(name)
        return { mode, names: next }
      }),
    [mode],
  )
  const toggleGroup = (key: string) =>
    setCollapsedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  // ---- time tracked per task (project scope only; Everything falls back to actual_time)
  const wantsTracked = state.columns.includes('tracked')
  const { data: entries } = useTimeEntries(project ? { project: project.name } : {}, { enabled: wantsTracked && !!project })
  const tracked = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of entries ?? []) if (e.task) m.set(e.task, (m.get(e.task) ?? 0) + (e.hours || 0))
    return m
  }, [entries])

  // ---- the view pipeline
  const allProjects = useMemo(() => projects ?? (project ? [project] : []), [projects, project])
  const ctx = useMemo<ViewContext>(() => ({ today, me, users: users ?? [], projects: allProjects, includeEmptyGroups: false }), [today, me, users, allProjects])
  const visible = useMemo(() => applyViewPipeline(tasks, state, ctx), [tasks, state, ctx])
  const groups = useMemo(() => groupTasks(visible, state.groupBy, ctx, state.subtasks), [visible, state.groupBy, ctx, state.subtasks])
  const columns = useMemo(() => state.columns.filter((k) => COLUMN_BY_KEY[k] && k !== 'subject' && (k !== 'project' || !project)), [state.columns, project])
  const members = project?.memberIds

  const quickAdd = useCallback(
    async (presets: Partial<NewTask>, subject: string) => {
      await create.mutateAsync({
        subject,
        status: 'Open',
        priority: DEFAULT_PRIORITY,
        ...(project ? { project: project.name, company: project.company } : {}),
        ...presets,
      })
    },
    [create, project],
  )

  // ---- states
  if (isLoading && tasks.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col" data-testid="list-view-loading">
        <ColumnHeader columns={columns} leadingPad={canEdit ? 42 : 26} />
        <SkeletonRows rows={10} columns={4} className="px-1" />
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
        data-testid="list-view-error"
      />
    )
  }
  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={ListTodo}
        title="No tasks yet"
        description={canEdit ? 'Add the first task. Press Enter to keep adding more.' : 'Tasks appear here once the Project Manager adds them.'}
        action={canEdit ? <TaskQuickAdd onSubmit={(s) => quickAdd({}, s)} label="Add the first task" className="w-[440px] justify-center" /> : undefined}
        className="min-h-0 flex-1"
        data-testid="list-view-empty"
      />
    )
  }
  if (visible.length === 0) {
    const closedHidden = !state.showClosed && tasks.some((t) => isClosedStatus(t.status))
    return (
      <EmptyState
        icon={SearchX}
        title="No tasks match this view"
        description={closedHidden ? 'Filters, search or Me mode hide every task, and closed tasks are hidden.' : 'Filters, search or Me mode hide every task.'}
        action={
          <div className="flex items-center gap-2">
            <Button onClick={() => patch({ filters: [], search: '', meMode: false })}>Clear filters</Button>
            {closedHidden && (
              <Button variant="ghost" leftIcon={<EyeOff />} onClick={() => patch({ showClosed: true })}>
                Show closed
              </Button>
            )}
          </div>
        }
        className="min-h-0 flex-1"
        data-testid="list-view-no-match"
      />
    )
  }

  const renderRow = (r: Row) => (
    <TaskRow
      key={r.task.name}
      task={r.task}
      columns={columns}
      onOpen={onOpenTask}
      users={userMap}
      today={today}
      actions={actions}
      depth={r.depth}
      childCount={r.childCount}
      expanded={r.open}
      onToggleExpand={r.childCount > 0 ? () => toggleParent(r.task.name) : undefined}
      projects={allProjects}
      members={members}
      showCheckbox={canEdit}
      selected={selectedSet.has(r.task.name)}
      onSelectChange={canEdit ? (on) => (on ? select(r.task.name) : deselect(r.task.name)) : undefined}
      trackedHours={tracked.get(r.task.name)}
    />
  )

  return (
    <div className="relative flex min-h-0 flex-1 flex-col" data-testid="list-view">
      <div className="min-h-0 flex-1 overflow-auto pb-16" role="table" aria-label="Tasks" aria-rowcount={visible.length}>
        <div style={{ minWidth: rowMinWidth(columns) }}>
          <ColumnHeader columns={columns} leadingPad={canEdit ? 42 : 26} sortBy={state.sortBy} sortDir={state.sortDir} onSort={(s) => setSort(s)} />
          {groups.map((group) => {
            const groupKey = `${state.groupBy}:${group.key}`
            const open = !collapsedGroups.has(groupKey)
            const rows = open ? flattenGroup(group, isOpen) : []
            const presets = canEdit ? presetsFor(group, today) : null
            const showAdd = presets !== null
            return (
              <section key={groupKey} className="pb-3" aria-label={`${group.label} (${group.all.length})`} data-group={group.key}>
                {state.groupBy !== 'none' && (
                  <GroupHeader
                    label={group.label}
                    color={group.color}
                    count={group.all.length}
                    open={open}
                    onToggle={() => toggleGroup(groupKey)}
                    onAdd={
                      showAdd
                        ? () => {
                            if (!open) toggleGroup(groupKey)
                            setAddingIn(groupKey)
                          }
                        : undefined
                    }
                    style={{ top: COLUMN_HEADER_HEIGHT }}
                    className="border-b border-transparent"
                  />
                )}
                {open && (
                  <div role="rowgroup">
                    {rows.length > VIRTUALIZE_THRESHOLD ? (
                      <VirtualList
                        items={rows}
                        getKey={(r) => r.task.name}
                        estimateSize={ROW_HEIGHT}
                        dynamic={false}
                        renderRow={(r) => renderRow(r)}
                        role="presentation"
                        rowRole="presentation"
                        style={{ height: Math.min(rows.length * ROW_HEIGHT, VIRTUAL_MAX_HEIGHT) }}
                        data-testid="list-virtual"
                      />
                    ) : (
                      rows.map(renderRow)
                    )}
                    {showAdd && (
                      <TaskQuickAdd
                        key={addingIn === groupKey ? `${groupKey}-adding` : groupKey}
                        autoFocus={addingIn === groupKey}
                        onCancel={() => setAddingIn((cur) => (cur === groupKey ? null : cur))}
                        onSubmit={(subject) => quickAdd(presets, subject)}
                        className="border-b border-border"
                        depth={0}
                      />
                    )}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      </div>
      {canEdit && selection.length > 0 && <ListBulkBar tasks={tasks} />}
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

interface ColumnHeaderProps {
  columns: string[]
  /** Left padding of the Name label so it lines up with row titles. */
  leadingPad: number
  sortBy?: SortBy
  sortDir?: 'asc' | 'desc'
  onSort?: (sortBy: SortBy) => void
}

/** Sticky header row aligned with `TaskRow` cells; sortable columns toggle the view's sort. */
function ColumnHeader({ columns, leadingPad, sortBy, sortDir, onSort }: ColumnHeaderProps) {
  const label = (key: string, text: string, className?: string, style?: CSSProperties) => {
    const sort = SORT_FOR_COLUMN[key]
    const active = sort !== undefined && sort === sortBy
    const Arrow = sortDir === 'desc' ? ArrowDown : ArrowUp
    const align = COLUMN_BY_KEY[key]?.align
    return (
      <div key={key} role="columnheader" aria-sort={active ? (sortDir === 'desc' ? 'descending' : 'ascending') : undefined} className={cn('flex items-center overflow-hidden px-1', align === 'right' && 'justify-end', align === 'center' && 'justify-center', className)} style={style}>
        {sort && onSort ? (
          <button
            type="button"
            onClick={() => onSort(sort)}
            className={cn('inline-flex min-w-0 items-center gap-1 rounded-sm px-1 py-0.5 hover:bg-bg-hover hover:text-text', active && 'text-text')}
            title={`Sort by ${text}`}
          >
            <span className="truncate">{text}</span>
            {active && <Arrow className="size-3 shrink-0" aria-hidden="true" />}
          </button>
        ) : (
          <span className="truncate px-1">{text}</span>
        )}
      </div>
    )
  }
  return (
    <div
      role="row"
      className="sticky top-0 z-20 flex w-full items-center border-b border-border bg-bg text-xs font-medium text-text-3"
      style={{ height: COLUMN_HEADER_HEIGHT, minWidth: rowMinWidth(columns) }}
      data-testid="list-column-header"
    >
      {label('subject', 'Name', 'flex-1', { minWidth: COLUMN_BY_KEY.subject?.minWidth ?? 220, paddingLeft: leadingPad })}
      {columns.map((key) => label(key, COLUMN_BY_KEY[key]?.label ?? key, undefined, cellStyle(key)))}
    </div>
  )
}
