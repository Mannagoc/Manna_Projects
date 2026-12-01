import type {
  FilterField,
  FilterOp,
  GroupBy,
  ProjectFields,
  ProjectStatus,
  SortBy,
  SubtasksMode,
  TaskFields,
  TaskPriority,
  TaskStatus,
  ViewKind,
} from './types'

// ---------------------------------------------------------------------------
// Statuses
// ---------------------------------------------------------------------------

export interface StatusDef {
  value: TaskStatus
  /** ClickUp-style display name. */
  label: string
  /** CSS token name (defined in src/styles/globals.css) */
  token: string
  /** Fallback hex colour (ARCHITECTURE §4). */
  color: string
  isClosed: boolean
  /** Group key used when `Overdue` is merged into the Open group. */
  groupKey: 'open' | 'working' | 'review' | 'overdue' | 'completed' | 'cancelled'
}

/** Ordered — the order is also the status sort order and the board column order. */
export const TASK_STATUSES: readonly StatusDef[] = [
  { value: 'Open', label: 'To Do', token: '--color-status-open', color: '#87909e', isClosed: false, groupKey: 'open' },
  { value: 'Working', label: 'In Progress', token: '--color-status-working', color: '#4194f6', isClosed: false, groupKey: 'working' },
  { value: 'Pending Review', label: 'In Review', token: '--color-status-review', color: '#f9a825', isClosed: false, groupKey: 'review' },
  { value: 'Overdue', label: 'Overdue', token: '--color-status-overdue', color: '#e8384f', isClosed: false, groupKey: 'overdue' },
  { value: 'Completed', label: 'Complete', token: '--color-status-completed', color: '#6bc950', isClosed: true, groupKey: 'completed' },
  { value: 'Cancelled', label: 'Cancelled', token: '--color-status-cancelled', color: '#b5bcc2', isClosed: true, groupKey: 'cancelled' },
] as const

export const STATUS_BY_VALUE: Readonly<Record<TaskStatus, StatusDef>> = Object.fromEntries(
  TASK_STATUSES.map((s) => [s.value, s]),
) as Record<TaskStatus, StatusDef>

export const STATUS_ORDER: Readonly<Record<TaskStatus, number>> = Object.fromEntries(
  TASK_STATUSES.map((s, i) => [s.value, i]),
) as Record<TaskStatus, number>

export const CLOSED_STATUSES: readonly TaskStatus[] = ['Completed', 'Cancelled']
export const OPEN_STATUSES: readonly TaskStatus[] = ['Open', 'Working', 'Pending Review', 'Overdue']

export function isClosedStatus(status: TaskStatus): boolean {
  return STATUS_BY_VALUE[status]?.isClosed ?? false
}

export function statusLabel(status: TaskStatus): string {
  return STATUS_BY_VALUE[status]?.label ?? status
}

export function statusColor(status: TaskStatus): string {
  return STATUS_BY_VALUE[status]?.color ?? '#87909e'
}

// ---------------------------------------------------------------------------
// Priorities
// ---------------------------------------------------------------------------

export interface PriorityDef {
  value: TaskPriority
  label: string
  token: string
  color: string
  /** Higher = more urgent (sort order). */
  rank: number
}

/** Ordered from most to least urgent (ClickUp flag order). */
export const PRIORITIES: readonly PriorityDef[] = [
  { value: 'Urgent', label: 'Urgent', token: '--color-priority-urgent', color: '#f50000', rank: 4 },
  { value: 'High', label: 'High', token: '--color-priority-high', color: '#ffcc00', rank: 3 },
  { value: 'Medium', label: 'Normal', token: '--color-priority-medium', color: '#6fddff', rank: 2 },
  { value: 'Low', label: 'Low', token: '--color-priority-low', color: '#d8d8d8', rank: 1 },
] as const

export const PRIORITY_BY_VALUE: Readonly<Record<TaskPriority, PriorityDef>> = Object.fromEntries(
  PRIORITIES.map((p) => [p.value, p]),
) as Record<TaskPriority, PriorityDef>

export const PRIORITY_RANK: Readonly<Record<TaskPriority, number>> = Object.fromEntries(
  PRIORITIES.map((p) => [p.value, p.rank]),
) as Record<TaskPriority, number>

export const DEFAULT_PRIORITY: TaskPriority = 'Medium'
export const DEFAULT_STATUS: TaskStatus = 'Open'

export function priorityColor(priority: TaskPriority | null | undefined): string {
  return priority ? (PRIORITY_BY_VALUE[priority]?.color ?? '#d8d8d8') : '#d8d8d8'
}

// ---------------------------------------------------------------------------
// Project statuses
// ---------------------------------------------------------------------------

export interface ProjectStatusDef {
  value: ProjectStatus
  label: string
  color: string
  isClosed: boolean
}

export const PROJECT_STATUSES: readonly ProjectStatusDef[] = [
  { value: 'Open', label: 'Active', color: '#4194f6', isClosed: false },
  { value: 'On hold', label: 'On hold', color: '#f9a825', isClosed: false },
  { value: 'Completed', label: 'Completed', color: '#6bc950', isClosed: true },
  { value: 'Cancelled', label: 'Cancelled', color: '#b5bcc2', isClosed: true },
] as const

export const PROJECT_STATUS_BY_VALUE: Readonly<Record<ProjectStatus, ProjectStatusDef>> = Object.fromEntries(
  PROJECT_STATUSES.map((s) => [s.value, s]),
) as Record<ProjectStatus, ProjectStatusDef>

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

export interface ViewKindDef {
  value: ViewKind
  label: string
  /** lucide-react icon name. */
  icon: string
  /** Shown in the project view tabs (overview is project-only, see `PROJECT_VIEWS`). */
  everything: boolean
}

export const VIEW_KINDS: readonly ViewKindDef[] = [
  { value: 'list', label: 'List', icon: 'List', everything: true },
  { value: 'board', label: 'Board', icon: 'Kanban', everything: true },
  { value: 'calendar', label: 'Calendar', icon: 'Calendar', everything: true },
  { value: 'gantt', label: 'Gantt', icon: 'GanttChart', everything: true },
  { value: 'table', label: 'Table', icon: 'Table', everything: true },
  { value: 'workload', label: 'Workload', icon: 'Users', everything: true },
  { value: 'activity', label: 'Activity', icon: 'Activity', everything: false },
] as const

export const PROJECT_VIEWS: readonly ViewKind[] = ['overview', 'list', 'board', 'calendar', 'gantt', 'table', 'workload', 'activity']
export const EVERYTHING_VIEWS: readonly ViewKind[] = ['list', 'board', 'calendar', 'gantt', 'table', 'workload']
export const DEFAULT_VIEW: ViewKind = 'list'

export function isViewKind(value: string | undefined | null): value is ViewKind {
  return value != null && PROJECT_VIEWS.includes(value as ViewKind)
}

export interface GroupByDef {
  value: GroupBy
  label: string
}

export const GROUP_BY_OPTIONS: readonly GroupByDef[] = [
  { value: 'status', label: 'Status' },
  { value: 'assignee', label: 'Assignee' },
  { value: 'priority', label: 'Priority' },
  { value: 'dueDate', label: 'Due date' },
  { value: 'project', label: 'Project' },
  { value: 'tags', label: 'Tags' },
  { value: 'none', label: 'None' },
] as const

export interface SortByDef {
  value: SortBy
  label: string
}

export const SORT_OPTIONS: readonly SortByDef[] = [
  { value: 'status', label: 'Status' },
  { value: 'priority', label: 'Priority' },
  { value: 'due', label: 'Due date' },
  { value: 'start', label: 'Start date' },
  { value: 'created', label: 'Date created' },
  { value: 'modified', label: 'Date updated' },
  { value: 'subject', label: 'Name' },
  { value: 'progress', label: 'Progress' },
  { value: 'estimate', label: 'Time estimate' },
  { value: 'assignee', label: 'Assignee' },
] as const

export const SUBTASK_MODES: ReadonlyArray<{ value: SubtasksMode; label: string }> = [
  { value: 'collapsed', label: 'Collapse all' },
  { value: 'expanded', label: 'Expand all' },
  { value: 'separate', label: 'As separate tasks' },
]

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

export const FILTER_FIELDS: ReadonlyArray<{ value: FilterField; label: string }> = [
  { value: 'status', label: 'Status' },
  { value: 'priority', label: 'Priority' },
  { value: 'assignee', label: 'Assignee' },
  { value: 'tag', label: 'Tag' },
  { value: 'project', label: 'Project' },
  { value: 'due', label: 'Due date' },
  { value: 'start', label: 'Start date' },
  { value: 'search', label: 'Name contains' },
]

export const FILTER_OPS_BY_FIELD: Readonly<Record<FilterField, readonly FilterOp[]>> = {
  status: ['in', 'not_in'],
  priority: ['in', 'not_in', 'is_not_set'],
  assignee: ['in', 'not_in', 'is_set', 'is_not_set'],
  tag: ['in', 'not_in', 'is_set', 'is_not_set'],
  project: ['in', 'not_in'],
  due: ['overdue', 'today', 'tomorrow', 'this_week', 'next_7_days', 'no_date', 'is_set', 'before', 'after', 'between'],
  start: ['today', 'this_week', 'next_7_days', 'no_date', 'is_set', 'before', 'after', 'between'],
  search: ['contains'],
}

export const FILTER_OP_LABELS: Readonly<Record<FilterOp, string>> = {
  is: 'is',
  is_not: 'is not',
  in: 'is any of',
  not_in: 'is none of',
  is_set: 'is set',
  is_not_set: 'is not set',
  contains: 'contains',
  overdue: 'is overdue',
  today: 'is today',
  tomorrow: 'is tomorrow',
  this_week: 'is this week',
  next_7_days: 'in the next 7 days',
  no_date: 'has no date',
  between: 'is between',
  before: 'is before',
  after: 'is after',
}

// ---------------------------------------------------------------------------
// Columns (list / table)
// ---------------------------------------------------------------------------

export interface ColumnDef {
  key: string
  label: string
  width: number
  minWidth: number
  editable: boolean
  /** Cannot be hidden. */
  always?: boolean
  align?: 'left' | 'right' | 'center'
}

export const TASK_COLUMNS: readonly ColumnDef[] = [
  { key: 'subject', label: 'Name', width: 380, minWidth: 220, editable: true, always: true },
  { key: 'status', label: 'Status', width: 130, minWidth: 100, editable: true },
  { key: 'assignees', label: 'Assignee', width: 120, minWidth: 80, editable: true },
  { key: 'exp_end_date', label: 'Due date', width: 120, minWidth: 90, editable: true },
  { key: 'priority', label: 'Priority', width: 100, minWidth: 70, editable: true, align: 'center' },
  { key: 'tags', label: 'Tags', width: 170, minWidth: 100, editable: true },
  { key: 'expected_time', label: 'Time estimate', width: 110, minWidth: 80, editable: true, align: 'right' },
  { key: 'tracked', label: 'Time tracked', width: 110, minWidth: 80, editable: false, align: 'right' },
  { key: 'progress', label: 'Progress', width: 130, minWidth: 90, editable: true },
  { key: 'project', label: 'Project', width: 170, minWidth: 100, editable: false },
  { key: 'exp_start_date', label: 'Start date', width: 120, minWidth: 90, editable: true },
  { key: 'completed_on', label: 'Completed on', width: 120, minWidth: 90, editable: false },
  { key: 'type', label: 'Task type', width: 120, minWidth: 80, editable: true },
  { key: 'is_milestone', label: 'Milestone', width: 90, minWidth: 70, editable: true, align: 'center' },
  { key: 'parent_task', label: 'Parent task', width: 170, minWidth: 100, editable: false },
  { key: 'creation', label: 'Date created', width: 120, minWidth: 90, editable: false },
  { key: 'modified', label: 'Date updated', width: 120, minWidth: 90, editable: false },
  { key: 'name', label: 'ID', width: 140, minWidth: 100, editable: false },
] as const

export const COLUMN_BY_KEY: Readonly<Record<string, ColumnDef>> = Object.fromEntries(
  TASK_COLUMNS.map((c) => [c.key, c]),
)

export const DEFAULT_LIST_COLUMNS: readonly string[] = [
  'assignees',
  'exp_end_date',
  'priority',
  'tags',
  'expected_time',
  'tracked',
  'progress',
]

/** Everything view also shows the project. */
export const DEFAULT_EVERYTHING_COLUMNS: readonly string[] = ['project', ...DEFAULT_LIST_COLUMNS]

export const DEFAULT_TABLE_COLUMNS: readonly string[] = [
  'status',
  'assignees',
  'exp_start_date',
  'exp_end_date',
  'priority',
  'tags',
  'expected_time',
  'tracked',
  'progress',
  'project',
  'completed_on',
]

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------

export interface ShortcutDef {
  /** Key sequence, e.g. `t`, `g h`, `mod+k`. */
  keys: string
  label: string
  /** Where the shortcut applies. */
  scope: 'global' | 'list' | 'modal' | 'navigation'
  /** Only available to a user who can edit. */
  pmOnly?: boolean
}

export const KEYBOARD_SHORTCUTS: readonly ShortcutDef[] = [
  { keys: 'mod+k', label: 'Command palette', scope: 'global' },
  { keys: 't', label: 'New task', scope: 'global', pmOnly: true },
  { keys: '/', label: 'Search', scope: 'global' },
  { keys: 'm', label: 'Assign selected task to me', scope: 'list', pmOnly: true },
  { keys: 'esc', label: 'Close / clear selection', scope: 'global' },
  { keys: '?', label: 'Keyboard shortcuts', scope: 'global' },
  { keys: 'g h', label: 'Go to Home', scope: 'navigation' },
  { keys: 'g i', label: 'Go to Inbox', scope: 'navigation' },
  { keys: 'g e', label: 'Go to Everything', scope: 'navigation' },
  { keys: 'g d', label: 'Go to Dashboard', scope: 'navigation' },
  { keys: 'g r', label: 'Go to Reports', scope: 'navigation' },
  { keys: 'g m', label: 'Go to Meeting', scope: 'navigation' },
  { keys: 'up / down', label: 'Move between tasks', scope: 'list' },
  { keys: 'enter', label: 'Open task', scope: 'list' },
  { keys: 'space', label: 'Select task', scope: 'list' },
  { keys: 'left / right', label: 'Previous / next task', scope: 'modal' },
] as const

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

export const SPACE_COLORS: readonly string[] = [
  '#7b68ee',
  '#f06292',
  '#ff7043',
  '#ffb300',
  '#43a047',
  '#26a69a',
  '#29b6f6',
  '#5c6bc0',
  '#ab47bc',
  '#8d6e63',
  '#ec407a',
  '#00acc1',
] as const

/** Stable hash → colour from `SPACE_COLORS` (same seed ⇒ same colour). */
export function colorForString(seed: string, palette: readonly string[] = SPACE_COLORS): string {
  let h = 0
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0
  }
  const idx = Math.abs(h) % palette.length
  return palette[idx] ?? palette[0] ?? '#7b68ee'
}

// ---------------------------------------------------------------------------
// Field lists (for patch filtering / wire conversion)
// ---------------------------------------------------------------------------

/** Every writable Task field (keys of `TaskFields`). */
export const TASK_FIELD_KEYS: ReadonlyArray<keyof TaskFields> = [
  'subject',
  'project',
  'status',
  'priority',
  'description',
  'parent_task',
  'is_group',
  'is_milestone',
  'exp_start_date',
  'exp_end_date',
  'expected_time',
  'progress',
  'completed_on',
  'completed_by',
  'review_date',
  'closing_date',
  'act_start_date',
  'act_end_date',
  'type',
  'color',
  'task_weight',
  'company',
  'department',
]

/** Task Check fields (0/1 on the wire, boolean in the domain). */
export const TASK_CHECK_FIELDS: ReadonlyArray<keyof TaskFields> = ['is_group', 'is_milestone']

/** Every writable Project field (keys of `ProjectFields`). */
export const PROJECT_FIELD_KEYS: ReadonlyArray<keyof ProjectFields> = [
  'project_name',
  'status',
  'project_type',
  'priority',
  'percent_complete_method',
  'is_active',
  'expected_start_date',
  'expected_end_date',
  'percent_complete',
  'notes',
  'company',
  'department',
]

/** Pick only known writable Task fields from an arbitrary patch. */
export function pickTaskFields(patch: Partial<TaskFields>): Partial<TaskFields> {
  const out: Partial<TaskFields> = {}
  for (const k of TASK_FIELD_KEYS) {
    if (k in patch && patch[k] !== undefined) (out as Record<string, unknown>)[k] = patch[k]
  }
  return out
}

/** Pick only known writable Project fields from an arbitrary patch. */
export function pickProjectFields(patch: Partial<ProjectFields>): Partial<ProjectFields> {
  const out: Partial<ProjectFields> = {}
  for (const k of PROJECT_FIELD_KEYS) {
    if (k in patch && patch[k] !== undefined) (out as Record<string, unknown>)[k] = patch[k]
  }
  return out
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

export const DEFAULT_CAPACITY_HOURS = 8
export const WORKLOAD_WINDOW_DAYS = 14
/** Lists virtualise beyond this many rows. */
export const VIRTUALIZE_THRESHOLD = 150
export const DEMO_PASSWORD = 'demo'
export const DEMO_STORAGE_KEY = 'manna-projects.demo.v1'
export const SETTINGS_KEY_PREFIX = 'manna-projects'
export const PM_ROLES: readonly string[] = ['Projects Manager', 'System Manager', 'Administrator']
export const ADMIN_ROLES: readonly string[] = ['System Manager', 'Administrator']
export const MEMBER_ROLE = 'Projects User'
export const GENERAL_SPACE = 'General'
