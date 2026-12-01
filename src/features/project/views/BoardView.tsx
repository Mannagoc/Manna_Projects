/**
 * BoardView — the ClickUp board. Columns come from the scope's view state
 * grouping (default status) through domain/views (`applyViewPipeline` →
 * `groupTasks`, empty status/priority/assignee groups kept so every column
 * has a home). Each column shows its colour, label and count, collapses to
 * a rail (persisted per scope in localStorage) and scrolls its cards
 * vertically inside the horizontally scrolling board. Editors drag cards
 * between status, priority and assignee columns (@dnd-kit with a
 * `DragOverlay`; the drop applies the column's value through
 * `useTaskActions()`, optimistic UI comes from the mutation hooks) and add
 * tasks from the "+ New task" row at the bottom of each column. Members get
 * a read-only board. Clicking a card opens the task.
 *
 * Props: `ViewProps` (scope, tasks, project, projects, isLoading, error,
 * onOpenTask, refetch). Default export is stable for ViewHost.
 */
import { DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { ChevronLeft, ChevronRight, CircleAlert, EyeOff, Plus, SearchX, SquareKanban } from 'lucide-react'
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppUser, NewTask, Project, Task } from '@/domain/types'
import { DEFAULT_PRIORITY, isClosedStatus } from '@/domain/constants'
import { today as todayFn } from '@/domain/dates'
import { applyViewPipeline, childrenMap, groupTasks, type TaskGroup, type ViewContext } from '@/domain/views'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { Button, EmptyState, IconButton, Skeleton } from '@/components/ui'
import { TaskQuickAdd } from '@/components/task/TaskQuickAdd'
import { useTaskActions } from '@/components/task/useTaskActions'
import { useCreateTask } from '@/queries/mutations'
import { useUserMap, useUsers } from '@/queries/useUsers'
import { useCurrentUserId } from '@/store/session'
import { useViewState } from '@/store/viewState'
import type { ViewProps } from '../viewTypes'
import { BoardCard } from './board/BoardCard'
import { collapsedColumnsKey, dropAction, isDroppableGroupBy, quickAddPresets, subtaskProgress } from './board/boardHelpers'

const COLUMN_WIDTH = 280
const RAIL_WIDTH = 40
/** Pointer must travel this far before a drag starts, so plain clicks still open the card. */
const DRAG_DISTANCE = 6
/** Clicks that land right after a drop are swallowed (the pointer-up lands on a card). */
const CLICK_SUPPRESS_MS = 250

interface CardData {
  task: Task
}

interface ColumnData {
  group: TaskGroup
}

export default function BoardView({ scope, tasks, project, projects, isLoading, error, onOpenTask, refetch }: ViewProps) {
  const { state, patch } = useViewState(scope)
  const me = useCurrentUserId()
  const { data: users } = useUsers()
  const userMap = useUserMap()
  const actions = useTaskActions()
  const { canEdit } = actions
  const create = useCreateTask()
  const today = todayFn()

  // ---- collapsed columns (persisted per scope) + the column whose quick add is open
  const [collapsed, setCollapsed] = useLocalStorage<string[]>(collapsedColumnsKey(scope), [])
  const collapsedSet = useMemo(() => new Set(collapsed), [collapsed])
  const toggleCollapsed = useCallback(
    (key: string) => setCollapsed((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])),
    [setCollapsed],
  )
  const [addingIn, setAddingIn] = useState<string | null>(null)

  // ---- the view pipeline
  const allProjects = useMemo(() => projects ?? (project ? [project] : []), [projects, project])
  const projectByName = useMemo(() => new Map(allProjects.map((p) => [p.name, p])), [allProjects])
  const ctx = useMemo<ViewContext>(() => ({ today, me, users: users ?? [], projects: allProjects, includeEmptyGroups: true }), [today, me, users, allProjects])
  const visible = useMemo(() => applyViewPipeline(tasks, state, ctx), [tasks, state, ctx])
  const groups = useMemo(() => groupTasks(visible, state.groupBy, ctx, state.subtasks), [visible, state.groupBy, ctx, state.subtasks])
  const children = useMemo(() => childrenMap(tasks), [tasks])
  const droppable = canEdit && isDroppableGroupBy(state.groupBy)

  // ---- drag and drop
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: DRAG_DISTANCE } }))
  const [activeTask, setActiveTask] = useState<Task | null>(null)
  const suppressClickUntil = useRef(0)
  const onDragStart = useCallback((e: DragStartEvent) => {
    const data = e.active.data.current as CardData | undefined
    setActiveTask(data?.task ?? null)
  }, [])
  const onDragEnd = useCallback(
    (e: DragEndEvent) => {
      setActiveTask(null)
      suppressClickUntil.current = Date.now() + CLICK_SUPPRESS_MS
      const task = (e.active.data.current as CardData | undefined)?.task
      const group = (e.over?.data.current as ColumnData | undefined)?.group
      if (!task || !group) return
      const action = dropAction(task, group)
      if (!action) return
      switch (action.kind) {
        case 'status':
          actions.setStatus(task, action.status)
          break
        case 'priority':
          actions.setPriority(task, action.priority)
          break
        case 'assignee':
          actions.setAssignees(task, action.assignees)
          break
        default:
          break
      }
    },
    [actions],
  )
  const onDragCancel = useCallback(() => {
    setActiveTask(null)
    suppressClickUntil.current = Date.now() + CLICK_SUPPRESS_MS
  }, [])
  const openTask = useCallback(
    (name: string) => {
      if (Date.now() < suppressClickUntil.current) return
      onOpenTask(name)
    },
    [onOpenTask],
  )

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
      <div className="flex min-h-0 flex-1 gap-3 overflow-hidden p-3" aria-busy="true" data-testid="board-view-loading">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex shrink-0 flex-col gap-2 rounded-card border border-border bg-bg-subtle p-2" style={{ width: COLUMN_WIDTH }}>
            <Skeleton variant="text" width={90} className="my-2" />
            {Array.from({ length: 3 - (i % 2) }, (_, c) => (
              <Skeleton key={c} height={74} />
            ))}
          </div>
        ))}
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
        data-testid="board-view-error"
      />
    )
  }
  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={SquareKanban}
        title="No tasks yet"
        description={canEdit ? 'Add the first task. Press Enter to keep adding more.' : 'Tasks appear here once the Project Manager adds them.'}
        action={canEdit ? <TaskQuickAdd onSubmit={(s) => quickAdd({}, s)} label="Add the first task" className="w-[440px] justify-center" /> : undefined}
        className="min-h-0 flex-1"
        data-testid="board-view-empty"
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
        data-testid="board-view-no-match"
      />
    )
  }

  const renderCard = (task: Task) => (
    <DraggableCard
      key={task.name}
      task={task}
      disabled={!droppable}
      users={userMap}
      today={today}
      project={project ? null : (projectByName.get(task.project ?? '') ?? null)}
      subtasks={subtaskProgress(children.get(task.name))}
      onOpen={openTask}
    />
  )

  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
      <div className="flex min-h-0 flex-1 items-stretch gap-3 overflow-x-auto overflow-y-hidden p-3" role="list" aria-label="Board columns" data-testid="board-view" data-group-by={state.groupBy}>
        {groups.map((group) => {
          const groupKey = `${state.groupBy}:${group.key}`
          const presets = canEdit ? quickAddPresets(group, today) : null
          return (
            <BoardColumn
              key={groupKey}
              group={group}
              collapsed={collapsedSet.has(groupKey)}
              onToggleCollapse={() => toggleCollapsed(groupKey)}
              droppable={droppable}
              onAdd={
                presets
                  ? () => {
                      if (collapsedSet.has(groupKey)) toggleCollapsed(groupKey)
                      setAddingIn(groupKey)
                    }
                  : undefined
              }
              quickAdd={
                presets ? (
                  <TaskQuickAdd
                    key={addingIn === groupKey ? `${groupKey}-adding` : groupKey}
                    autoFocus={addingIn === groupKey}
                    onCancel={() => setAddingIn((cur) => (cur === groupKey ? null : cur))}
                    onSubmit={(subject) => quickAdd(presets, subject)}
                    label="New task"
                    className="rounded-control"
                  />
                ) : null
              }
            >
              {group.items.map(renderCard)}
            </BoardColumn>
          )
        })}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeTask && (
          <BoardCard
            task={activeTask}
            users={userMap}
            today={today}
            project={project ? null : (projectByName.get(activeTask.project ?? '') ?? null)}
            subtasks={subtaskProgress(children.get(activeTask.name))}
            overlay
            style={{ width: COLUMN_WIDTH - 16 }}
          />
        )}
      </DragOverlay>
    </DndContext>
  )
}

// ---------------------------------------------------------------------------
// Column
// ---------------------------------------------------------------------------

interface BoardColumnProps {
  group: TaskGroup
  collapsed: boolean
  onToggleCollapse: () => void
  /** Cards can be dropped here (editors on status/priority/assignee boards). */
  droppable: boolean
  /** Editors: focuses the quick add (hidden for closed status columns). */
  onAdd?: () => void
  quickAdd?: ReactNode
  children: ReactNode
}

/** One Kanban column: coloured header with count, the droppable card list and the quick add. */
function BoardColumn({ group, collapsed, onToggleCollapse, droppable, onAdd, quickAdd, children }: BoardColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: group.key, data: { group } satisfies ColumnData, disabled: !droppable || collapsed })
  const fill = group.color ?? 'var(--color-text-3)'
  const count = group.all.length

  if (collapsed) {
    return (
      <div role="listitem" className="flex h-full shrink-0 flex-col items-center rounded-card border border-border bg-bg-subtle py-2" style={{ width: RAIL_WIDTH }} data-testid={`board-column-${group.key}`} data-collapsed>
        <IconButton label={`Expand ${group.label}`} icon={<ChevronRight />} size="xs" onClick={onToggleCollapse} />
        <button type="button" onClick={onToggleCollapse} className="mt-2 flex flex-col items-center gap-2 rounded-sm px-1 py-1 hover:bg-bg-hover" aria-label={`Expand ${group.label} (${count} tasks)`}>
          <span className="inline-flex rotate-180 items-center rounded-sm px-1.5 py-2 text-xs font-semibold uppercase tracking-wide text-white [writing-mode:vertical-rl]" style={{ backgroundColor: fill }}>
            {group.label}
          </span>
          <span className="text-xs tnum text-text-3">{count}</span>
        </button>
      </div>
    )
  }

  return (
    <section
      role="listitem"
      aria-label={`${group.label} (${count})`}
      className={cn('flex h-full shrink-0 flex-col rounded-card border border-border bg-bg-subtle transition-colors', isOver && 'border-brand bg-brand-soft/60')}
      style={{ width: COLUMN_WIDTH }}
      data-testid={`board-column-${group.key}`}
      data-group={group.key}
    >
      <header className="group/header flex h-10 shrink-0 items-center gap-2 px-2">
        <span className="inline-flex h-5 min-w-0 items-center rounded-sm px-2 text-xs font-semibold uppercase tracking-wide text-white" style={{ backgroundColor: fill }}>
          <span className="truncate">{group.label}</span>
        </span>
        <span className="text-xs tnum text-text-3" aria-label={`${count} tasks`}>
          {count}
        </span>
        <span className="ml-auto inline-flex items-center gap-0.5">
          {onAdd && <IconButton label="New task" icon={<Plus />} size="xs" onClick={onAdd} className="opacity-0 group-hover/header:opacity-100 focus-visible:opacity-100" data-testid="board-column-add" />}
          <IconButton label={`Collapse ${group.label}`} icon={<ChevronLeft />} size="xs" onClick={onToggleCollapse} />
        </span>
      </header>
      <div ref={setNodeRef} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2" data-testid="board-column-cards">
        {children}
        {count === 0 && !isOver && <p className="rounded-card border border-dashed border-border px-3 py-4 text-center text-xs text-text-3">{droppable ? 'Drop a card here' : 'No tasks'}</p>}
      </div>
      {quickAdd && <footer className="shrink-0 border-t border-border px-1">{quickAdd}</footer>}
    </section>
  )
}

// ---------------------------------------------------------------------------
// Draggable card
// ---------------------------------------------------------------------------

interface DraggableCardProps {
  task: Task
  disabled: boolean
  users: Map<string, AppUser>
  today: string
  project: Project | null
  subtasks: ReturnType<typeof subtaskProgress>
  onOpen: (name: string) => void
}

/** A card with dnd-kit drag listeners; the dragged original dims while the overlay follows the pointer. */
function DraggableCard({ task, disabled, users, today, project, subtasks, onOpen }: DraggableCardProps) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: task.name, data: { task } satisfies CardData, disabled })
  return (
    <BoardCard
      ref={setNodeRef}
      task={task}
      users={users}
      today={today}
      project={project}
      subtasks={subtasks}
      onOpen={onOpen}
      className={cn(!disabled && 'cursor-grab', isDragging && 'opacity-40')}
      {...listeners}
      {...attributes}
    />
  )
}
