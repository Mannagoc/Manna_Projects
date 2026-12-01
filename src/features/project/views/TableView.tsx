/**
 * TableView — the spreadsheet. Tasks run through domain/views
 * (`applyViewPipeline` → `groupTasks`) with the scope's persisted view
 * state; every column of `TASK_COLUMNS` the view state lists is rendered
 * (Project only in Everything) behind a sticky header whose cells sort on
 * click, resize with a drag handle (or ←/→ on the handle) and reorder /
 * reset / hide through a per-column menu. Widths and order persist per scope
 * in localStorage (`table/tableColumns`). Rows are virtualised with
 * @tanstack/react-virtual (group header rows included when grouped, subtasks
 * nested with a chevron), editors edit inline through the pickers and
 * rename through `InlineEdit`, members get static chips. Row checkboxes feed
 * the shared selection + `ListBulkBar`; the Name opens the task; the CSV
 * button exports the visible rows and columns through `lib/csv`.
 *
 * Props: `ViewProps` (scope, tasks, project, projects, isLoading, error,
 * onOpenTask, refetch). Default export is stable for ViewHost.
 */
import { useVirtualizer } from '@tanstack/react-virtual'
import { ArrowDown, ArrowDownNarrowWide, ArrowUp, ArrowUpNarrowWide, ChevronDown, CircleAlert, Download, EyeOff, ListTodo, MoveLeft, MoveRight, RotateCcw, SearchX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { toast } from 'sonner'
import type { SortBy, SortDir, SubtasksMode, Task } from '@/domain/types'
import { COLUMN_BY_KEY, DEFAULT_PRIORITY, isClosedStatus } from '@/domain/constants'
import { today as todayFn } from '@/domain/dates'
import { applyViewPipeline, groupTasks, type TaskGroup, type ViewContext } from '@/domain/views'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { downloadCsv, toCsv } from '@/lib/csv'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { Button, Checkbox, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, EmptyState, IconButton, SkeletonRows } from '@/components/ui'
import { DueReasonDialog } from '@/components/task/DueReasonDialog'
import { GroupHeader } from '@/components/task/GroupHeader'
import { TaskQuickAdd } from '@/components/task/TaskQuickAdd'
import { useTaskActions } from '@/components/task/useTaskActions'
import { useCreateTask } from '@/queries/mutations'
import { useTimeEntries } from '@/queries/useTimesheets'
import { useUserMap, useUsers } from '@/queries/useUsers'
import { useCurrentUserId } from '@/store/session'
import { useSelection, useUi } from '@/store/ui'
import { useViewState } from '@/store/viewState'
import type { ViewProps } from '../viewTypes'
import { ListBulkBar } from './ListBulkBar'
import { TableRow } from './table/TableRow'
import {
  CHECKBOX_CELL_WIDTH,
  EMPTY_LAYOUT,
  LEAD_CELL_WIDTH,
  SORT_FOR_COLUMN,
  SUBJECT_KEY,
  TABLE_ROW_HEIGHT,
  cellStyle,
  columnWidth,
  csvColumnsFor,
  moveColumn,
  rowWidth,
  tableLayoutKey,
  visibleTableColumns,
  type CellTextContext,
  type TableLayout,
} from './table/tableColumns'

const HEADER_HEIGHT = 32
const GROUP_ROW_HEIGHT = 32
/** Room under the last row for the floating bulk bar. */
const FOOTER_PAD = 72
const KEY_RESIZE_STEP = 16
const NO_NAMES: ReadonlySet<string> = new Set()

type RowModel =
  | { kind: 'group'; key: string; group: TaskGroup; open: boolean }
  | { kind: 'task'; key: string; task: Task; depth: number; childCount: number; open: boolean }

export default function TableView({ scope, tasks, project, projects, isLoading, error, onOpenTask, refetch }: ViewProps) {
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
  const setSelection = useUi((s) => s.setSelection)
  const clearSelection = useUi((s) => s.clearSelection)
  useEffect(() => () => clearSelection(), [clearSelection, scope])
  const selectedSet = useMemo(() => new Set(selection), [selection])

  // ---- column layout (persisted per scope)
  const [layout, setLayout] = useLocalStorage<TableLayout>(tableLayoutKey(scope), EMPTY_LAYOUT)
  const widths = layout.widths
  const columns = useMemo(() => visibleTableColumns(state.columns, layout.order, !!project), [state.columns, layout.order, project])
  const resize = useCallback((key: string, width: number) => setLayout((l) => ({ ...l, widths: { ...l.widths, [key]: columnWidth(key, { [key]: width }) } })), [setLayout])
  const resetWidth = useCallback(
    (key: string) =>
      setLayout((l) => {
        const next = { ...l.widths }
        delete next[key]
        return { ...l, widths: next }
      }),
    [setLayout],
  )
  const move = useCallback((key: string, dir: -1 | 1) => setLayout((l) => ({ ...l, order: moveColumn(columns, key, dir) })), [setLayout, columns])
  const hide = useCallback((key: string) => patch({ columns: state.columns.filter((k) => k !== key) }), [patch, state.columns])

  // ---- collapsed groups / toggled parents (local UI state)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set())
  const [toggledState, setToggledState] = useState<{ mode: SubtasksMode; names: Set<string> }>(() => ({ mode: state.subtasks, names: new Set() }))
  const toggled = toggledState.mode === state.subtasks ? toggledState.names : NO_NAMES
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
  const toggleGroup = useCallback(
    (key: string) =>
      setCollapsedGroups((prev) => {
        const next = new Set(prev)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return next
      }),
    [],
  )

  // ---- time tracked per task (project scope only; Everything falls back to actual_time)
  const wantsTracked = columns.includes('tracked')
  const { data: entries } = useTimeEntries(project ? { project: project.name } : {}, { enabled: wantsTracked && !!project })
  const tracked = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of entries ?? []) if (e.task) m.set(e.task, (m.get(e.task) ?? 0) + (e.hours || 0))
    return m
  }, [entries])

  // ---- the view pipeline
  const allProjects = useMemo(() => projects ?? (project ? [project] : []), [projects, project])
  const projectByName = useMemo(() => new Map(allProjects.map((p) => [p.name, p])), [allProjects])
  const taskByName = useMemo(() => new Map(tasks.map((t) => [t.name, t])), [tasks])
  const ctx = useMemo<ViewContext>(() => ({ today, me, users: users ?? [], projects: allProjects, includeEmptyGroups: false }), [today, me, users, allProjects])
  const visible = useMemo(() => applyViewPipeline(tasks, state, ctx), [tasks, state, ctx])
  const groups = useMemo(() => groupTasks(visible, state.groupBy, ctx, state.subtasks), [visible, state.groupBy, ctx, state.subtasks])
  const rows = useMemo<RowModel[]>(() => {
    const out: RowModel[] = []
    for (const group of groups) {
      const groupKey = `${state.groupBy}:${group.key}`
      const open = !collapsedGroups.has(groupKey)
      if (state.groupBy !== 'none') out.push({ kind: 'group', key: groupKey, group, open })
      if (!open) continue
      const seen = new Set<string>()
      const visit = (task: Task, depth: number) => {
        if (seen.has(task.name)) return
        seen.add(task.name)
        const kids = group.children[task.name] ?? []
        const expanded = kids.length > 0 && isOpen(task.name)
        out.push({ kind: 'task', key: `${groupKey}:${task.name}`, task, depth, childCount: kids.length, open: expanded })
        if (expanded) for (const k of kids) visit(k, depth + 1)
      }
      for (const t of group.items) if ((group.depth[t.name] ?? 0) === 0) visit(t, 0)
    }
    return out
  }, [groups, state.groupBy, collapsedGroups, isOpen])
  const shownTasks = useMemo(() => rows.flatMap((r) => (r.kind === 'task' ? [r.task] : [])), [rows])
  const members = project?.memberIds
  const leading = canEdit ? CHECKBOX_CELL_WIDTH : LEAD_CELL_WIDTH
  const totalWidth = rowWidth(columns, widths, leading)

  // ---- virtualisation (the scroll container holds the sticky header, then the rows)
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (rows[i]?.kind === 'group' ? GROUP_ROW_HEIGHT : TABLE_ROW_HEIGHT),
    getItemKey: (i) => rows[i]?.key ?? i,
    overscan: 12,
    scrollMargin: HEADER_HEIGHT,
  })

  // ---- select all / CSV
  const allSelected = shownTasks.length > 0 && shownTasks.every((t) => selectedSet.has(t.name))
  const someSelected = !allSelected && shownTasks.some((t) => selectedSet.has(t.name))
  const selectAll = useCallback((on: boolean) => (on ? setSelection(shownTasks.map((t) => t.name)) : clearSelection()), [setSelection, clearSelection, shownTasks])
  const exportCsv = useCallback(() => {
    const cellCtx: CellTextContext = { today, users: userMap, projects: projectByName, tracked, tasks: taskByName }
    const csv = toCsv(shownTasks, csvColumnsFor(columns, cellCtx))
    const base = (project?.project_name ?? 'everything').replace(/[^\w.-]+/g, '-').toLowerCase()
    downloadCsv(`${base}-tasks-${today}`, csv)
    toast.success(`Exported ${shownTasks.length} task${shownTasks.length === 1 ? '' : 's'} to CSV`)
  }, [today, userMap, projectByName, tracked, taskByName, shownTasks, columns, project])

  const quickAdd = useCallback(
    async (subject: string) => {
      await create.mutateAsync({ subject, status: 'Open', priority: DEFAULT_PRIORITY, ...(project ? { project: project.name, company: project.company } : {}) })
    },
    [create, project],
  )

  // ---- states
  if (isLoading && tasks.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col" aria-busy="true" data-testid="table-view-loading">
        <HeaderRow columns={columns} widths={widths} leading={leading} />
        <SkeletonRows rows={12} columns={5} className="px-1" />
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
        data-testid="table-view-error"
      />
    )
  }
  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={ListTodo}
        title="No tasks yet"
        description={canEdit ? 'Add the first task. Press Enter to keep adding more.' : 'Tasks appear here once the Project Manager adds them.'}
        action={canEdit ? <TaskQuickAdd onSubmit={quickAdd} label="Add the first task" className="w-[440px] justify-center" /> : undefined}
        className="min-h-0 flex-1"
        data-testid="table-view-empty"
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
        data-testid="table-view-no-match"
      />
    )
  }

  const renderRow = (row: RowModel) => {
    if (row.kind === 'group') {
      return <GroupHeader label={row.group.label} color={row.group.color} count={row.group.all.length} open={row.open} onToggle={() => toggleGroup(row.key)} className="border-b border-border bg-bg-subtle" style={{ position: 'static', height: GROUP_ROW_HEIGHT }} />
    }
    const { task } = row
    return (
      <TableRow
        task={task}
        columns={columns}
        widths={widths}
        onOpen={onOpenTask}
        users={userMap}
        today={today}
        actions={actions}
        showCheckbox={canEdit}
        selected={selectedSet.has(task.name)}
        onSelectChange={canEdit ? (on) => (on ? select(task.name) : deselect(task.name)) : undefined}
        members={members}
        projectName={task.project ? (projectByName.get(task.project)?.project_name ?? task.project) : ''}
        parentSubject={task.parent_task ? taskByName.get(task.parent_task)?.subject : undefined}
        trackedHours={tracked.get(task.name)}
        depth={row.depth}
        childCount={row.childCount}
        expanded={row.open}
        onToggleExpand={row.childCount > 0 ? () => toggleParent(task.name) : undefined}
      />
    )
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col" data-testid="table-view">
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border px-3 text-xs text-text-2">
        <span className="tnum" data-testid="table-count">
          {shownTasks.length} task{shownTasks.length === 1 ? '' : 's'} · {columns.length + 1} columns
        </span>
        <Button size="xs" variant="ghost" leftIcon={<Download />} onClick={exportCsv} title="Export the visible rows and columns" data-testid="table-csv">
          CSV
        </Button>
      </div>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto" role="table" aria-label="Tasks" aria-rowcount={shownTasks.length}>
        <div style={{ minWidth: totalWidth }}>
          <HeaderRow
            columns={columns}
            widths={widths}
            leading={leading}
            sortBy={state.sortBy}
            sortDir={state.sortDir}
            onSort={(s, d) => setSort(s, d)}
            onResize={resize}
            onResetWidth={resetWidth}
            onMove={move}
            onHide={hide}
            selectAll={canEdit ? { checked: allSelected, indeterminate: someSelected, onChange: selectAll } : undefined}
          />
          <div role="rowgroup" style={{ height: virtualizer.getTotalSize(), position: 'relative' }} data-testid="table-rows">
            {virtualizer.getVirtualItems().map((v) => {
              const row = rows[v.index]
              if (!row) return null
              return (
                <div
                  key={v.key}
                  data-index={v.index}
                  style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: v.size, transform: `translateY(${v.start - virtualizer.options.scrollMargin}px)` }}
                >
                  {renderRow(row)}
                </div>
              )
            })}
          </div>
          <div style={{ height: FOOTER_PAD }} aria-hidden="true" />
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

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------

interface HeaderRowProps {
  columns: readonly string[]
  widths: Readonly<Record<string, number>>
  leading: number
  sortBy?: SortBy
  sortDir?: SortDir
  onSort?: (sortBy: SortBy, dir?: SortDir) => void
  onResize?: (key: string, width: number) => void
  onResetWidth?: (key: string) => void
  onMove?: (key: string, dir: -1 | 1) => void
  onHide?: (key: string) => void
  selectAll?: { checked: boolean; indeterminate: boolean; onChange: (on: boolean) => void }
}

/** Sticky header: select-all, the Name cell and one resizable, sortable, reorderable cell per column. */
function HeaderRow({ columns, widths, leading, sortBy, sortDir, onSort, onResize, onResetWidth, onMove, onHide, selectAll }: HeaderRowProps) {
  const shared = { sortBy, sortDir, onSort, onResize, onResetWidth }
  return (
    <div role="row" className="sticky top-0 z-20 flex items-center border-b border-border bg-bg text-xs font-medium text-text-3" style={{ height: HEADER_HEIGHT, minWidth: rowWidth(columns, widths, leading) }} data-testid="table-header">
      <div role="columnheader" className="flex shrink-0 items-center justify-center" style={{ width: leading, flex: `0 0 ${leading}px` }}>
        {selectAll && <Checkbox checked={selectAll.checked} indeterminate={selectAll.indeterminate} onCheckedChange={selectAll.onChange} aria-label="Select all tasks" data-testid="table-select-all" />}
      </div>
      <HeaderCell colKey={SUBJECT_KEY} width={columnWidth(SUBJECT_KEY, widths)} first last {...shared} />
      {columns.map((key, i) => (
        <HeaderCell key={key} colKey={key} width={columnWidth(key, widths)} first={i === 0} last={i === columns.length - 1} onMove={onMove} onHide={onHide} bordered {...shared} />
      ))}
    </div>
  )
}

interface HeaderCellProps {
  colKey: string
  width: number
  first: boolean
  last: boolean
  bordered?: boolean
  sortBy?: SortBy
  sortDir?: SortDir
  onSort?: (sortBy: SortBy, dir?: SortDir) => void
  onResize?: (key: string, width: number) => void
  onResetWidth?: (key: string) => void
  onMove?: (key: string, dir: -1 | 1) => void
  onHide?: (key: string) => void
}

function HeaderCell({ colKey, width, first, last, bordered, sortBy, sortDir, onSort, onResize, onResetWidth, onMove, onHide }: HeaderCellProps) {
  const def = COLUMN_BY_KEY[colKey]
  const label = def?.label ?? colKey
  const sort = SORT_FOR_COLUMN[colKey]
  const active = sort !== undefined && sort === sortBy
  const Arrow = sortDir === 'desc' ? ArrowDown : ArrowUp
  const align = def?.align

  const startResize = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (!onResize || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const handle = e.currentTarget
    const startX = e.clientX
    const startWidth = width
    handle.setPointerCapture(e.pointerId)
    const onMoveP = (ev: PointerEvent) => onResize(colKey, startWidth + (ev.clientX - startX))
    const onUp = () => {
      handle.removeEventListener('pointermove', onMoveP)
      handle.removeEventListener('pointerup', onUp)
      handle.removeEventListener('pointercancel', onUp)
    }
    handle.addEventListener('pointermove', onMoveP)
    handle.addEventListener('pointerup', onUp)
    handle.addEventListener('pointercancel', onUp)
  }
  const onHandleKey = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (!onResize) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      onResize(colKey, width + (e.key === 'ArrowRight' ? KEY_RESIZE_STEP : -KEY_RESIZE_STEP))
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      onResetWidth?.(colKey)
    }
  }

  return (
    <div
      role="columnheader"
      aria-sort={active ? (sortDir === 'desc' ? 'descending' : 'ascending') : undefined}
      className={cn('group/head relative flex h-full items-center gap-0.5 overflow-hidden px-1', bordered && 'border-l border-border', align === 'right' && 'justify-end', align === 'center' && 'justify-center')}
      style={cellStyle(colKey, { [colKey]: width })}
      data-testid={`table-header-${colKey}`}
    >
      {sort && onSort ? (
        <button type="button" onClick={() => onSort(sort)} className={cn('inline-flex min-w-0 items-center gap-1 rounded-sm px-1 py-0.5 hover:bg-bg-hover hover:text-text', active && 'text-text')} title={`Sort by ${label}`}>
          <span className="truncate">{label}</span>
          {active && <Arrow className="size-3 shrink-0" aria-hidden="true" />}
        </button>
      ) : (
        <span className="truncate px-1">{label}</span>
      )}
      {(onMove || onHide || onResetWidth || (sort && onSort)) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={`${label} column options`} icon={<ChevronDown />} size="xs" tooltip={false} className="ml-auto shrink-0 opacity-0 group-hover/head:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100" data-testid={`table-header-menu-${colKey}`} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[180px]">
            {sort && onSort && (
              <>
                <DropdownMenuItem icon={<ArrowUpNarrowWide />} onSelect={() => onSort(sort, 'asc')}>
                  Sort ascending
                </DropdownMenuItem>
                <DropdownMenuItem icon={<ArrowDownNarrowWide />} onSelect={() => onSort(sort, 'desc')}>
                  Sort descending
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            {onMove && (
              <>
                <DropdownMenuItem icon={<MoveLeft />} disabled={first} onSelect={() => onMove(colKey, -1)}>
                  Move left
                </DropdownMenuItem>
                <DropdownMenuItem icon={<MoveRight />} disabled={last} onSelect={() => onMove(colKey, 1)}>
                  Move right
                </DropdownMenuItem>
              </>
            )}
            {onResetWidth && (
              <DropdownMenuItem icon={<RotateCcw />} onSelect={() => onResetWidth(colKey)}>
                Reset width
              </DropdownMenuItem>
            )}
            {onHide && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem icon={<EyeOff />} onSelect={() => onHide(colKey)}>
                  Hide column
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {onResize && (
        <span
          role="separator"
          aria-orientation="vertical"
          aria-label={`Resize ${label} column`}
          tabIndex={0}
          onPointerDown={startResize}
          onDoubleClick={() => onResetWidth?.(colKey)}
          onKeyDown={onHandleKey}
          className="absolute inset-y-0 right-0 w-1.5 cursor-col-resize hover:bg-brand/60 focus-visible:bg-brand/60 focus-visible:outline-none"
          data-testid={`table-resize-${colKey}`}
        />
      )}
    </div>
  )
}
