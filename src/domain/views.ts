/**
 * Pure view model: filters, sorting, grouping, subtask arrangement
 * (ARCHITECTURE §7). Views never re-implement these.
 *
 * The persisted `ViewState` store (and the `useViewState(scope)` hook) lives in
 * `src/store/viewState.ts`; this module stays free of React/zustand.
 */
import type {
  AppUser,
  FilterField,
  FilterOp,
  FilterRule,
  FilterValue,
  GroupBy,
  Project,
  SortBy,
  SortDir,
  SubtasksMode,
  Task,
  TaskPriority,
  TaskStatus,
  ViewState,
} from './types'
import {
  DEFAULT_EVERYTHING_COLUMNS,
  DEFAULT_LIST_COLUMNS,
  PRIORITIES,
  PRIORITY_RANK,
  STATUS_BY_VALUE,
  STATUS_ORDER,
  TASK_STATUSES,
  colorForString,
  isClosedStatus,
} from './constants'
import { addDays, dateOnly, endOfWeek, startOfWeek } from './dates'
import { stripHtml } from './format'
import { isOverdue } from './deadlines'

export interface ViewContext {
  today: string
  /** Current user id (for `me` filters and Me mode). */
  me?: string | null
  users?: AppUser[]
  projects?: Project[]
  /** Put `Overdue` tasks into the Open ("To Do") group (default true, ARCHITECTURE §6). */
  mergeOverdue?: boolean
  /** Keep empty status/priority/due groups so "+ Add task" has a home (default true). */
  includeEmptyGroups?: boolean
}

/** Sentinel accepted in assignee filters, resolved against `ctx.me`. */
export const ME = 'me'
export const UNASSIGNED = '__unassigned__'

let ruleSeq = 0
export function makeRule(field: FilterField, op: FilterOp, value?: FilterValue): FilterRule {
  ruleSeq += 1
  return { id: `${field}-${op}-${Date.now().toString(36)}-${ruleSeq}`, field, op, value: value ?? null }
}

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

function asList(value: FilterValue | undefined): string[] {
  if (value == null) return []
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [value]
}

function asRange(value: FilterValue | undefined): [string | null, string | null] {
  if (Array.isArray(value)) return [value[0] ?? null, value[1] ?? null]
  return [typeof value === 'string' ? value : null, null]
}

function resolveUsers(values: string[], ctx: ViewContext): string[] {
  return values.map((v) => (v === ME ? (ctx.me ?? '') : v)).filter(Boolean)
}

function matchDate(
  date: string | null,
  op: FilterOp,
  value: FilterValue | undefined,
  ctx: ViewContext,
  task: Task,
): boolean {
  switch (op) {
    case 'overdue':
      return isOverdue(task, ctx.today)
    case 'today':
      return date === ctx.today
    case 'tomorrow':
      return date === addDays(ctx.today, 1)
    case 'this_week':
      return date !== null && date >= startOfWeek(ctx.today) && date <= endOfWeek(ctx.today)
    case 'next_7_days':
      return date !== null && date >= ctx.today && date <= addDays(ctx.today, 7)
    case 'no_date':
    case 'is_not_set':
      return date === null
    case 'is_set':
      return date !== null
    case 'before': {
      const [a] = asRange(value)
      return date !== null && a !== null && date < a
    }
    case 'after': {
      const [a] = asRange(value)
      return date !== null && a !== null && date > a
    }
    case 'between': {
      const [a, b] = asRange(value)
      return date !== null && (a === null || date >= a) && (b === null || date <= b)
    }
    case 'is': {
      const [a] = asRange(value)
      return date === a
    }
    case 'is_not': {
      const [a] = asRange(value)
      return date !== a
    }
    default:
      return true
  }
}

function matchSet(actual: string[], op: FilterOp, wanted: string[]): boolean {
  switch (op) {
    case 'is':
      return wanted.length === 0 || actual.some((a) => a === wanted[0])
    case 'is_not':
      return !actual.some((a) => a === wanted[0])
    case 'in':
      return wanted.length === 0 || actual.some((a) => wanted.includes(a))
    case 'not_in':
      return !actual.some((a) => wanted.includes(a))
    case 'is_set':
      return actual.length > 0
    case 'is_not_set':
      return actual.length === 0
    case 'contains':
      return wanted.length === 0 || actual.some((a) => wanted.some((w) => a.toLowerCase().includes(w.toLowerCase())))
    default:
      return true
  }
}

export function matchesRule(task: Task, rule: FilterRule, ctx: ViewContext): boolean {
  const values = asList(rule.value)
  switch (rule.field) {
    case 'status':
      return matchSet([task.status], rule.op, values)
    case 'priority':
      return matchSet(task.priority ? [task.priority] : [], rule.op, values)
    case 'assignee': {
      const wanted = resolveUsers(values, ctx)
      if (wanted.includes(UNASSIGNED)) {
        // UNASSIGNED is a pseudo-user matching tasks with an empty `_assign`.
        // An empty `rest` must not fall through to matchSet's "empty list = no constraint".
        const rest = wanted.filter((w) => w !== UNASSIGNED)
        const unassigned = task.assignees.length === 0
        const anyOfRest = rest.length > 0 && task.assignees.some((a) => rest.includes(a))
        switch (rule.op) {
          case 'in':
            return unassigned || anyOfRest
          case 'not_in':
            return !unassigned && !anyOfRest
          case 'is':
            return wanted[0] === UNASSIGNED ? unassigned : matchSet(task.assignees, 'is', wanted)
          case 'is_not':
            return wanted[0] === UNASSIGNED ? !unassigned : matchSet(task.assignees, 'is_not', wanted)
          default:
            break
        }
      }
      return matchSet(task.assignees, rule.op, wanted)
    }
    case 'tag':
      return matchSet(task.tags, rule.op, values)
    case 'project':
      return matchSet(task.project ? [task.project] : [], rule.op, values)
    case 'due':
      return matchDate(dateOnly(task.exp_end_date), rule.op, rule.value, ctx, task)
    case 'start':
      return matchDate(dateOnly(task.exp_start_date), rule.op, rule.value, ctx, task)
    case 'search':
      return searchMatches(task, values.join(' '))
    default:
      return true
  }
}

/** AND of all rules. */
export function applyFilters(tasks: Task[], rules: FilterRule[], ctx: ViewContext): Task[] {
  if (rules.length === 0) return tasks
  return tasks.filter((t) => rules.every((r) => matchesRule(t, r, ctx)))
}

function searchMatches(task: Task, text: string): boolean {
  const q = text.trim().toLowerCase()
  if (!q) return true
  const terms = q.split(/\s+/)
  const hay = `${task.subject} ${task.name} ${task.tags.join(' ')} ${stripHtml(task.description)}`.toLowerCase()
  return terms.every((term) => hay.includes(term))
}

export function searchTasks(tasks: Task[], text: string): Task[] {
  if (!text.trim()) return tasks
  return tasks.filter((t) => searchMatches(t, text))
}

/** Only tasks assigned to `me` (empty when `me` is unknown). */
export function meMode(tasks: Task[], me: string | null | undefined): Task[] {
  if (!me) return []
  return tasks.filter((t) => t.assignees.includes(me))
}

export function hideClosed(tasks: Task[]): Task[] {
  return tasks.filter((t) => !isClosedStatus(t.status))
}

// ---------------------------------------------------------------------------
// Sorting
// ---------------------------------------------------------------------------

function cmpStr(a: string | null | undefined, b: string | null | undefined): number {
  const x = a ?? ''
  const y = b ?? ''
  return x.localeCompare(y, undefined, { sensitivity: 'base', numeric: true })
}

/** Dates: nulls always last regardless of direction. */
function cmpDateNullsLast(a: string | null, b: string | null, dir: SortDir): number {
  if (!a && !b) return 0
  if (!a) return 1
  if (!b) return -1
  const r = a < b ? -1 : a > b ? 1 : 0
  return dir === 'asc' ? r : -r
}

function userLabel(id: string, ctx?: ViewContext): string {
  return ctx?.users?.find((u) => u.name === id)?.full_name ?? id
}

/** Final tie-break shared by every sort: subject (case-insensitive, numeric-aware), then name. */
function cmpTie(a: Task, b: Task): number {
  return cmpStr(a.subject, b.subject) || cmpStr(a.name, b.name)
}

/**
 * Date-type sorts (`due`, `start`, `created`, `modified`) compare calendar
 * days (the columns show dates), nulls last in both directions; tasks on the
 * same day fall back to subject, then name (always ascending).
 */
export function sortTasks(tasks: Task[], sortBy: SortBy, dir: SortDir = 'asc', ctx?: ViewContext): Task[] {
  const sign = dir === 'asc' ? 1 : -1
  const sorted = [...tasks]
  sorted.sort((a, b) => {
    let r = 0
    switch (sortBy) {
      case 'status':
        r = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99)
        break
      case 'priority':
        // "asc" = most urgent first (what people expect when they pick Priority)
        r = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0)
        break
      case 'due':
        return cmpDateNullsLast(dateOnly(a.exp_end_date), dateOnly(b.exp_end_date), dir) || cmpTie(a, b)
      case 'start':
        return cmpDateNullsLast(dateOnly(a.exp_start_date), dateOnly(b.exp_start_date), dir) || cmpTie(a, b)
      case 'created':
        return cmpDateNullsLast(dateOnly(a.creation), dateOnly(b.creation), dir) || cmpTie(a, b)
      case 'modified':
        return cmpDateNullsLast(dateOnly(a.modified), dateOnly(b.modified), dir) || cmpTie(a, b)
      case 'subject':
        r = cmpStr(a.subject, b.subject)
        break
      case 'progress':
        r = (a.progress ?? 0) - (b.progress ?? 0)
        break
      case 'estimate':
        r = (a.expected_time ?? 0) - (b.expected_time ?? 0)
        break
      case 'assignee':
        r = cmpStr(userLabel(a.assignees[0] ?? '', ctx), userLabel(b.assignees[0] ?? '', ctx))
        break
      default:
        r = 0
    }
    if (r === 0) r = cmpTie(a, b)
    return r * sign
  })
  return sorted
}

// ---------------------------------------------------------------------------
// Subtasks
// ---------------------------------------------------------------------------

export function childrenMap(tasks: Task[]): Map<string, Task[]> {
  const map = new Map<string, Task[]>()
  for (const t of tasks) {
    if (!t.parent_task) continue
    const list = map.get(t.parent_task)
    if (list) list.push(t)
    else map.set(t.parent_task, [t])
  }
  return map
}

export interface Arrangement {
  /** Row order. */
  items: Task[]
  /** Nesting depth per task name (0 = root row). */
  depth: Record<string, number>
  /** Direct children per parent (within the arranged set, incl. collapsed ones). */
  children: Record<string, Task[]>
}

/**
 * Arrange tasks for display (order of `tasks` is preserved among siblings):
 *  - collapsed: only roots (a task whose parent is not in the set); children available in `children`.
 *  - expanded: roots followed by their descendants (depth-first).
 *  - separate: every task is its own root row.
 */
export function arrangeSubtasks(tasks: Task[], mode: SubtasksMode): Arrangement {
  const depth: Record<string, number> = {}
  const children: Record<string, Task[]> = {}
  if (mode === 'separate') {
    for (const t of tasks) depth[t.name] = 0
    return { items: tasks, depth, children }
  }
  const inSet = new Set(tasks.map((t) => t.name))
  const byParent = new Map<string, Task[]>()
  const roots: Task[] = []
  for (const t of tasks) {
    if (t.parent_task && inSet.has(t.parent_task)) {
      const list = byParent.get(t.parent_task)
      if (list) list.push(t)
      else byParent.set(t.parent_task, [t])
    } else {
      roots.push(t)
    }
  }
  for (const [parent, kids] of byParent) children[parent] = kids
  const items: Task[] = []
  const visit = (t: Task, d: number) => {
    depth[t.name] = d
    items.push(t)
    if (mode === 'expanded') {
      for (const k of byParent.get(t.name) ?? []) visit(k, d + 1)
    }
  }
  for (const r of roots) visit(r, 0)
  if (mode === 'collapsed') {
    // children keep a depth so a row can render them when the chevron opens
    const mark = (t: Task, d: number) => {
      for (const k of byParent.get(t.name) ?? []) {
        depth[k.name] = d + 1
        mark(k, d + 1)
      }
    }
    for (const r of roots) mark(r, 0)
  }
  return { items, depth, children }
}

// ---------------------------------------------------------------------------
// Grouping
// ---------------------------------------------------------------------------

export interface TaskGroup {
  key: string
  label: string
  color: string | null
  /** Rows in display order (roots only when subtasks are collapsed). */
  items: Task[]
  /** Every task of the group (before subtask arrangement). */
  all: Task[]
  depth: Record<string, number>
  children: Record<string, Task[]>
  /** Group kind, so the UI knows what a "+ Add task" in this group should preset. */
  by: GroupBy
  /** The raw group value (status value, user id, priority, project name, tag, due bucket). */
  value: string | null
}

export type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'this_week' | 'next_week' | 'later' | 'none'

export const DUE_BUCKETS: ReadonlyArray<{ key: DueBucket; label: string; color: string }> = [
  { key: 'overdue', label: 'Overdue', color: '#e8384f' },
  { key: 'today', label: 'Today', color: '#f9a825' },
  { key: 'tomorrow', label: 'Tomorrow', color: '#4194f6' },
  { key: 'this_week', label: 'This week', color: '#7b68ee' },
  { key: 'next_week', label: 'Next week', color: '#26a69a' },
  { key: 'later', label: 'Later', color: '#87909e' },
  { key: 'none', label: 'No due date', color: '#b5bcc2' },
]

export function dueBucket(task: Task, today: string): DueBucket {
  const due = dateOnly(task.exp_end_date)
  if (!due) return 'none'
  if (due < today) return isClosedStatus(task.status) ? 'later' : 'overdue'
  if (due === today) return 'today'
  if (due === addDays(today, 1)) return 'tomorrow'
  if (due <= endOfWeek(today)) return 'this_week'
  if (due <= endOfWeek(addDays(endOfWeek(today), 1))) return 'next_week'
  return 'later'
}

function finishGroup(
  key: string,
  label: string,
  color: string | null,
  all: Task[],
  by: GroupBy,
  value: string | null,
  mode: SubtasksMode,
): TaskGroup {
  const arr = arrangeSubtasks(all, mode)
  return { key, label, color, items: arr.items, all, depth: arr.depth, children: arr.children, by, value }
}

/**
 * Ordered groups. Tasks with several assignees/tags appear in each matching
 * group. Status and priority groups keep their canonical order (empty groups
 * included unless `ctx.includeEmptyGroups === false`).
 */
export function groupTasks(
  tasks: Task[],
  groupBy: GroupBy,
  ctx: ViewContext,
  subtasks: SubtasksMode = 'collapsed',
): TaskGroup[] {
  const includeEmpty = ctx.includeEmptyGroups !== false
  const groups: TaskGroup[] = []

  switch (groupBy) {
    case 'status': {
      const merge = ctx.mergeOverdue !== false
      for (const s of TASK_STATUSES) {
        if (merge && s.value === 'Overdue') continue
        const members = tasks.filter((t) => t.status === s.value || (merge && s.value === 'Open' && t.status === 'Overdue'))
        if (members.length === 0 && !includeEmpty) continue
        groups.push(finishGroup(s.value, s.label, s.color, members, 'status', s.value, subtasks))
      }
      return groups
    }
    case 'priority': {
      for (const p of PRIORITIES) {
        const members = tasks.filter((t) => t.priority === p.value)
        if (members.length === 0 && !includeEmpty) continue
        groups.push(finishGroup(p.value, p.label, p.color, members, 'priority', p.value, subtasks))
      }
      const none = tasks.filter((t) => !t.priority || !(t.priority in PRIORITY_RANK))
      if (none.length > 0) groups.push(finishGroup('none', 'No priority', '#d8d8d8', none, 'priority', null, subtasks))
      return groups
    }
    case 'assignee': {
      const ids = new Set<string>()
      for (const t of tasks) for (const a of t.assignees) ids.add(a)
      const ordered = [...ids].sort((a, b) => cmpStr(userLabel(a, ctx), userLabel(b, ctx)))
      for (const id of ordered) {
        const members = tasks.filter((t) => t.assignees.includes(id))
        groups.push(finishGroup(id, userLabel(id, ctx), colorForString(id), members, 'assignee', id, subtasks))
      }
      const none = tasks.filter((t) => t.assignees.length === 0)
      if (none.length > 0 || includeEmpty) {
        groups.push(finishGroup(UNASSIGNED, 'Unassigned', '#b5bcc2', none, 'assignee', null, subtasks))
      }
      return groups
    }
    case 'dueDate': {
      for (const b of DUE_BUCKETS) {
        const members = tasks.filter((t) => dueBucket(t, ctx.today) === b.key)
        if (members.length === 0 && !includeEmpty) continue
        groups.push(finishGroup(b.key, b.label, b.color, members, 'dueDate', b.key, subtasks))
      }
      return groups
    }
    case 'project': {
      const names = new Set<string>()
      for (const t of tasks) if (t.project) names.add(t.project)
      const label = (name: string) => ctx.projects?.find((p) => p.name === name)?.project_name ?? name
      const ordered = [...names].sort((a, b) => cmpStr(label(a), label(b)))
      for (const name of ordered) {
        const members = tasks.filter((t) => t.project === name)
        groups.push(finishGroup(name, label(name), colorForString(name), members, 'project', name, subtasks))
      }
      const none = tasks.filter((t) => !t.project)
      if (none.length > 0) groups.push(finishGroup('none', 'No project', '#b5bcc2', none, 'project', null, subtasks))
      return groups
    }
    case 'tags': {
      const tags = new Set<string>()
      for (const t of tasks) for (const tag of t.tags) tags.add(tag)
      for (const tag of [...tags].sort(cmpStr)) {
        const members = tasks.filter((t) => t.tags.includes(tag))
        groups.push(finishGroup(tag, tag, colorForString(tag), members, 'tags', tag, subtasks))
      }
      const none = tasks.filter((t) => t.tags.length === 0)
      if (none.length > 0) groups.push(finishGroup('none', 'No tags', '#b5bcc2', none, 'tags', null, subtasks))
      return groups
    }
    case 'none':
    default:
      return [finishGroup('all', 'All tasks', null, tasks, 'none', null, subtasks)]
  }
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

/** filters → search → Me mode → closed → sort (grouping is separate so Board/List can share). */
export function applyViewPipeline(tasks: Task[], state: ViewState, ctx: ViewContext): Task[] {
  let out = applyFilters(tasks, state.filters, ctx)
  out = searchTasks(out, state.search)
  if (state.meMode) out = meMode(out, ctx.me)
  if (!state.showClosed) out = hideClosed(out)
  return sortTasks(out, state.sortBy, state.sortDir, ctx)
}

/** Full pipeline including grouping and subtask arrangement. */
export function applyViewState(tasks: Task[], state: ViewState, ctx: ViewContext): TaskGroup[] {
  return groupTasks(applyViewPipeline(tasks, state, ctx), state.groupBy, ctx, state.subtasks)
}

export function defaultViewState(scope: string): ViewState {
  const everything = scope === 'everything'
  return {
    view: 'list',
    groupBy: 'status',
    sortBy: 'due',
    sortDir: 'asc',
    filters: [],
    search: '',
    meMode: false,
    showClosed: false,
    subtasks: 'collapsed',
    columns: [...(everything ? DEFAULT_EVERYTHING_COLUMNS : DEFAULT_LIST_COLUMNS)],
  }
}

/** Number of active filter chips (rules + search + me mode). */
export function activeFilterCount(state: ViewState): number {
  return state.filters.length + (state.search.trim() ? 1 : 0) + (state.meMode ? 1 : 0)
}

/** Quick helper used by pickers: the status pill colour / label for a status value. */
export function statusMeta(status: TaskStatus): { label: string; color: string } {
  const s = STATUS_BY_VALUE[status]
  return { label: s?.label ?? status, color: s?.color ?? '#87909e' }
}

export function priorityMeta(priority: TaskPriority | null): { label: string; color: string } {
  const p = PRIORITIES.find((x) => x.value === priority)
  return { label: p?.label ?? 'No priority', color: p?.color ?? '#d8d8d8' }
}
