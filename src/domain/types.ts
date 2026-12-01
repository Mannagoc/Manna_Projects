/**
 * Domain record types — mirror ERPNext field names exactly (snake_case) so a
 * `Partial<TaskFields>` patch can be sent to ERPNext unchanged (ARCHITECTURE §13).
 *
 * Conventions:
 *  - Check fields are booleans here (adapters convert 0/1).
 *  - Dates stay strings: `YYYY-MM-DD` for Date fields, `YYYY-MM-DD HH:mm:ss`
 *    for Datetime fields (`exp_start_date`, `exp_end_date`, Event `starts_on`,
 *    Timesheet Detail `from_time`/`to_time`).
 *  - Derived, parsed helpers are camelCase (`assignees`, `tags`, `dependsOn`,
 *    `memberIds`) and are never sent back to the server.
 *  - `name` is the identity everywhere (`TASK-2026-00001`, `PROJ-0001`, email).
 */

export type AdapterMode = 'erpnext' | 'mock'

// ---------------------------------------------------------------------------
// Task
// ---------------------------------------------------------------------------

/** The six visible statuses. `Template` tasks are excluded by the adapters. */
export type TaskStatus = 'Open' | 'Working' | 'Pending Review' | 'Overdue' | 'Completed' | 'Cancelled'
export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent'

/** Writable Task fields (the subset a `Partial<TaskFields>` patch may carry). */
export interface TaskFields {
  subject: string
  project: string | null
  status: TaskStatus
  priority: TaskPriority
  /** HTML (Text Editor). */
  description: string | null
  parent_task: string | null
  is_group: boolean
  is_milestone: boolean
  /** Datetime `YYYY-MM-DD HH:mm:ss`. */
  exp_start_date: string | null
  /** Datetime `YYYY-MM-DD HH:mm:ss` — the due date (time optional, default 00:00:00). */
  exp_end_date: string | null
  /** Estimate in hours. */
  expected_time: number
  /** 0..100 */
  progress: number
  /** Date `YYYY-MM-DD`; filled on completion. */
  completed_on: string | null
  /** User id; the app fills it (the server never does). */
  completed_by: string | null
  review_date: string | null
  closing_date: string | null
  /** Read-only in meta (derived from submitted timesheets); the app tries best-effort. */
  act_start_date: string | null
  act_end_date: string | null
  /** Link Task Type */
  type: string | null
  color: string | null
  task_weight: number
  company: string | null
  department: string | null
}

export interface Task extends TaskFields {
  name: string
  owner: string
  creation: string
  modified: string
  modified_by: string
  /** Hours from submitted timesheets (read-only). */
  actual_time: number
  is_template: boolean
  /** Derived from `_assign` (JSON list of user ids). */
  assignees: string[]
  /** Derived from `_user_tags`. */
  tags: string[]
  /** Derived from the `depends_on` child table (task names). Note: ERPNext appends every child to its parent's `depends_on`. */
  dependsOn: string[]
}

/** Input for `tasks.create`. Defaults: status Open, priority Medium. */
export interface NewTask extends Partial<Omit<TaskFields, 'subject'>> {
  subject: string
  assignees?: string[]
  tags?: string[]
  dependsOn?: string[]
}

export interface DocPermissions {
  read: boolean
  write: boolean
  create: boolean
  delete: boolean
  submit: boolean
  cancel: boolean
  amend: boolean
  print: boolean
  email: boolean
  report: boolean
  import: boolean
  export: boolean
  share: boolean
}

export interface TaskDetail {
  task: Task
  comments: Comment[]
  versions: VersionEntry[]
  /** ToDo rows (all statuses when readable). */
  assignments: Assignment[]
  attachments: Attachment[]
  permissions: DocPermissions
  tags: string[]
  timeEntries: TimeEntry[]
  subtasks: Task[]
  isFollowed: boolean
}

export interface TaskQuery {
  project?: string
  projects?: string[]
  assignee?: string
  status?: TaskStatus[]
  /** Include Completed/Cancelled tasks (default false). */
  includeClosed?: boolean
  /** Datetime; only tasks modified after this. */
  modifiedSince?: string
  limit?: number
  /** Only direct children of this task. */
  parent?: string
  /** Case-insensitive subject/name search. */
  search?: string
}

// ---------------------------------------------------------------------------
// Project / Space
// ---------------------------------------------------------------------------

export type ProjectStatus = 'Open' | 'On hold' | 'Completed' | 'Cancelled'
export type ProjectPriority = 'Low' | 'Medium' | 'High'
export type PercentCompleteMethod = 'Manual' | 'Task Completion' | 'Task Progress' | 'Task Weight'

export interface ProjectFields {
  project_name: string
  status: ProjectStatus
  /** Link Project Type (= Space). */
  project_type: string | null
  priority: ProjectPriority | null
  percent_complete_method: PercentCompleteMethod
  is_active: 'Yes' | 'No'
  /** Date */
  expected_start_date: string | null
  expected_end_date: string | null
  /** Only writable when `percent_complete_method === 'Manual'`. */
  percent_complete: number
  /** HTML */
  notes: string | null
  company: string | null
  department: string | null
}

export interface ProjectUser {
  user: string
  full_name: string
  email: string
  image: string | null
}

export interface Project extends ProjectFields {
  name: string
  owner: string
  creation: string
  modified: string
  /** From submitted timesheets (read-only). */
  actual_start_date: string | null
  actual_end_date: string | null
  actual_time: number
  users: ProjectUser[]
  /** Derived: `users[].user`. */
  memberIds: string[]
}

export interface NewProject extends Partial<Omit<ProjectFields, 'project_name'>> {
  project_name: string
  /** Member user ids. */
  users?: string[]
}

export interface ProjectQuery {
  status?: ProjectStatus[]
  type?: string
}

/** A Space = ERPNext Project Type. */
export interface Space {
  name: string
  description: string | null
  /** Derived: `colorForString(name)`. */
  color: string
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export interface AppUser {
  /** User id (email). */
  name: string
  full_name: string
  user_image: string | null
  enabled: boolean
}

export interface SessionUser extends AppUser {
  roles: string[]
  canEdit: boolean
  isAdmin: boolean
  /** Employee id when the user is linked to an Employee record. */
  employee: string | null
  mode: AdapterMode
}

// ---------------------------------------------------------------------------
// Activity records
// ---------------------------------------------------------------------------

export type CommentType =
  | 'Comment'
  | 'Like'
  | 'Info'
  | 'Label'
  | 'Workflow'
  | 'Created'
  | 'Submitted'
  | 'Cancelled'
  | 'Updated'
  | 'Deleted'
  | 'Assigned'
  | 'Assignment Completed'
  | 'Attachment'
  | 'Attachment Removed'
  | 'Shared'
  | 'Unshared'
  | 'Bot'
  | 'Relinked'
  | 'Edit'

export interface Comment {
  name: string
  /** HTML */
  content: string
  /** Author user id. */
  comment_email: string
  /** Author full name. */
  comment_by: string
  creation: string
  modified: string
  reference_doctype: string
  reference_name: string
  comment_type: CommentType
}

export type VersionValue = string | number | boolean | null
export type VersionChange = [field: string, oldValue: VersionValue, newValue: VersionValue]

export interface VersionEntry {
  name: string
  owner: string
  creation: string
  /** Document the version belongs to (Task name). */
  docname: string
  changed: VersionChange[]
}

export type AssignmentStatus = 'Open' | 'Closed' | 'Cancelled'

export interface Assignment {
  /** ToDo name when known. */
  name?: string
  user: string
  status: AssignmentStatus
  assigned_by: string | null
  /** ToDo `date` (Date). */
  date: string | null
  creation?: string
}

export interface Attachment {
  name: string
  file_name: string
  file_url: string
  is_private: boolean
  file_size: number
  creation?: string
  owner?: string
}

export interface TimeEntry {
  /** Timesheet name. */
  name: string
  /** Timesheet Detail row name. */
  row: string
  task: string | null
  project: string | null
  hours: number
  from_time: string | null
  to_time: string | null
  description: string | null
  user: string
  employee: string | null
  /** Date `YYYY-MM-DD` the hours belong to. */
  date: string
  activity_type?: string | null
  /** 0 Draft, 1 Submitted, 2 Cancelled */
  docstatus?: 0 | 1 | 2
}

export interface NewTimeEntry {
  task: string
  project?: string | null
  hours: number
  /** Date `YYYY-MM-DD` (default today). */
  date?: string
  description?: string | null
  from_time?: string | null
  to_time?: string | null
  /** Defaults to the session user. */
  user?: string
  activity_type?: string | null
}

export interface TimeQuery {
  task?: string
  project?: string
  user?: string
  /** Date `YYYY-MM-DD` inclusive. */
  from?: string
  to?: string
}

export type NotificationType = 'Assignment' | 'Mention' | 'Share' | 'Alert' | 'Energy Point' | (string & {})

export interface AppNotification {
  name: string
  /** HTML */
  subject: string
  type: NotificationType
  document_type: string | null
  document_name: string | null
  from_user: string | null
  read: boolean
  creation: string
}

export type MeetingStatus = 'Open' | 'Completed' | 'Closed' | 'Cancelled'

/** An ERPNext Event with `event_category = Meeting`. */
export interface Meeting {
  name: string
  subject: string
  /** Datetime */
  starts_on: string
  ends_on: string | null
  status: MeetingStatus
  /** Minutes (HTML). */
  description: string | null
  /** `reference_docname` when `reference_doctype = Project`. */
  project: string | null
  /** Participant user ids. */
  participants: string[]
  owner?: string
  creation?: string
}

export interface NewMeeting {
  subject: string
  starts_on: string
  ends_on?: string | null
  project?: string | null
  description?: string | null
  participants?: string[]
}

export interface MeetingQuery {
  /** Datetime or date, inclusive. */
  from: string
  to: string
  project?: string
}

// ---------------------------------------------------------------------------
// Admin / setup
// ---------------------------------------------------------------------------

export interface Diagnostics {
  versions: Record<string, string>
  user: string
  roles: string[]
  taskTrackChanges: boolean
  projectTrackChanges: boolean
  /** Evidence that the nightly overdue scheduler runs. */
  overdueScheduler: { overdueCount: number; lastFlip: string | null; healthy: boolean }
  counts: { projects: number; tasks: number; users: number; timesheets: number; events: number; versions: number }
  employee: string | null
  timezone: string | null
  checkedAt: string
  warnings: string[]
}

export interface PermRow {
  doctype: string
  role: string
  permlevel: number
  read: boolean
  write: boolean
  create: boolean
  delete: boolean
  submit: boolean
  cancel: boolean
  amend: boolean
  report: boolean
  export: boolean
  import: boolean
  share: boolean
  print: boolean
  email: boolean
  if_owner: boolean
  /** True when the row is a Custom DocPerm (vs the standard JSON). */
  custom?: boolean
}

export type PermAction = 'add' | 'update' | 'remove'

export interface PermissionStep {
  id: string
  doctype: string
  role: string
  permlevel: number
  action: PermAction
  /** Target flag values for `add`/`update`. */
  changes: Partial<Omit<PermRow, 'doctype' | 'role' | 'permlevel'>>
  description: string
}

export interface PermissionPlan {
  steps: PermissionStep[]
}

export interface ApplyResult {
  applied: string[]
  failed: Array<{ id: string; error: string }>
}

export interface UserPerm {
  name: string
  user: string
  /** Allowed doctype, e.g. `Project`. */
  allow: string
  for_value: string
  apply_to_all_doctypes: boolean
  is_default: boolean
}

export type SearchKind = 'task' | 'project' | 'space' | 'user' | 'page' | 'action'

export interface SearchHit {
  kind: SearchKind
  name: string
  title: string
  subtitle?: string
  /** Route to navigate to (the UI may compute it when absent). */
  route?: string
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

export type ViewKind = 'list' | 'board' | 'calendar' | 'gantt' | 'table' | 'workload' | 'activity' | 'overview'
export type GroupBy = 'status' | 'assignee' | 'priority' | 'dueDate' | 'project' | 'tags' | 'none'
export type SortBy =
  | 'status'
  | 'priority'
  | 'due'
  | 'start'
  | 'created'
  | 'modified'
  | 'subject'
  | 'progress'
  | 'estimate'
  | 'assignee'
export type SortDir = 'asc' | 'desc'
export type SubtasksMode = 'collapsed' | 'expanded' | 'separate'

export type FilterField = 'status' | 'priority' | 'assignee' | 'tag' | 'project' | 'due' | 'search' | 'start'
export type FilterOp =
  | 'is'
  | 'is_not'
  | 'in'
  | 'not_in'
  | 'is_set'
  | 'is_not_set'
  | 'contains'
  | 'overdue'
  | 'today'
  | 'tomorrow'
  | 'this_week'
  | 'next_7_days'
  | 'no_date'
  | 'between'
  | 'before'
  | 'after'

export type FilterValue = string | string[] | [string, string] | null

export interface FilterRule {
  id: string
  field: FilterField
  op: FilterOp
  value?: FilterValue
}

export interface ViewState {
  view: ViewKind
  groupBy: GroupBy
  sortBy: SortBy
  sortDir: SortDir
  filters: FilterRule[]
  search: string
  meMode: boolean
  showClosed: boolean
  subtasks: SubtasksMode
  /** Visible column keys (see `TASK_COLUMNS`). */
  columns: string[]
}
