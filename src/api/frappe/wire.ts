/**
 * Wire shapes (what ERPNext v16 sends/accepts) and the mapping to/from the
 * domain records in `@/domain/types`:
 *
 *  - Check fields: `0 | 1` on the wire ↔ `boolean` in the domain
 *  - `_assign`: JSON string list of user ids ↔ `assignees: string[]`
 *  - `_user_tags`: `"a,b"` (tolerate a leading comma) ↔ `tags: string[]`
 *  - `depends_on`: child rows `{task}` ↔ `dependsOn: string[]`
 *  - Version `data.changed` values are display-formatted (`dd-mm-yyyy` on the
 *    live site) → normalised to ISO in `VersionEntry`
 */
import type {
  AppNotification,
  AppUser,
  Assignment,
  AssignmentStatus,
  Attachment,
  Comment,
  CommentType,
  DocPermissions,
  Meeting,
  MeetingStatus,
  PermRow,
  Project,
  ProjectFields,
  ProjectUser,
  Task,
  TaskFields,
  TaskPriority,
  TaskStatus,
  TimeEntry,
  UserPerm,
  VersionChange,
  VersionEntry,
  VersionValue,
} from '@/domain/types'
import { PROJECT_FIELD_KEYS, TASK_CHECK_FIELDS, TASK_FIELD_KEYS } from '@/domain/constants'
import { wireBool, wireDate, wireDatetime, wireNumber, wireString } from './client'

export type WireCheck = 0 | 1
export type WireDocstatus = 0 | 1 | 2

// ---------------------------------------------------------------------------
// Wire types
// ---------------------------------------------------------------------------

export interface TaskDependsOnWire {
  name?: string
  task: string
  subject?: string | null
  project?: string | null
}

export interface TaskWire {
  name: string
  subject?: string | null
  project?: string | null
  status?: string | null
  priority?: string | null
  description?: string | null
  parent_task?: string | null
  is_group?: WireCheck | boolean | null
  is_milestone?: WireCheck | boolean | null
  is_template?: WireCheck | boolean | null
  exp_start_date?: string | null
  exp_end_date?: string | null
  expected_time?: number | string | null
  progress?: number | string | null
  completed_on?: string | null
  completed_by?: string | null
  review_date?: string | null
  closing_date?: string | null
  act_start_date?: string | null
  act_end_date?: string | null
  actual_time?: number | string | null
  type?: string | null
  color?: string | null
  task_weight?: number | string | null
  company?: string | null
  department?: string | null
  owner?: string | null
  creation?: string | null
  modified?: string | null
  modified_by?: string | null
  _assign?: string | null
  _user_tags?: string | null
  depends_on?: TaskDependsOnWire[] | null
  depends_on_tasks?: string | null
  [key: string]: unknown
}

export interface ProjectUserWire {
  name?: string
  user: string
  email?: string | null
  full_name?: string | null
  image?: string | null
}

export interface ProjectWire {
  name: string
  project_name?: string | null
  status?: string | null
  project_type?: string | null
  priority?: string | null
  percent_complete_method?: string | null
  is_active?: string | null
  expected_start_date?: string | null
  expected_end_date?: string | null
  actual_start_date?: string | null
  actual_end_date?: string | null
  actual_time?: number | string | null
  percent_complete?: number | string | null
  notes?: string | null
  company?: string | null
  department?: string | null
  owner?: string | null
  creation?: string | null
  modified?: string | null
  users?: ProjectUserWire[] | null
  [key: string]: unknown
}

export interface ProjectTypeWire {
  name: string
  project_type?: string | null
  description?: string | null
}

export interface ToDoWire {
  name: string
  allocated_to?: string | null
  assigned_by?: string | null
  status?: string | null
  date?: string | null
  description?: string | null
  reference_type?: string | null
  reference_name?: string | null
  creation?: string | null
  modified?: string | null
}

/** A docinfo comment row (`frappe.desk.form.load.getdoc`) or a Comment doc. */
export interface CommentWire {
  name: string
  content?: string | null
  owner?: string | null
  comment_email?: string | null
  comment_by?: string | null
  comment_type?: string | null
  creation?: string | null
  modified?: string | null
  reference_doctype?: string | null
  reference_name?: string | null
  published?: WireCheck | null
}

export interface VersionWire {
  name: string
  owner?: string | null
  creation?: string | null
  ref_doctype?: string | null
  docname?: string | null
  /** JSON string: `{"changed": [[field, old, new], …], "added": …, "removed": …, "row_changed": …}` */
  data?: string | VersionDataWire | null
}

export interface VersionDataWire {
  changed?: Array<[string, unknown, unknown]>
  added?: Array<[string, Record<string, unknown>]>
  removed?: Array<[string, Record<string, unknown>]>
  row_changed?: Array<[string, number, string, Array<[string, unknown, unknown]>]>
  [key: string]: unknown
}

export interface EventParticipantWire {
  name?: string
  reference_doctype: string
  reference_docname: string
  email?: string | null
  attending?: string | null
}

export interface EventWire {
  name: string
  subject?: string | null
  event_category?: string | null
  event_type?: string | null
  starts_on?: string | null
  ends_on?: string | null
  status?: string | null
  description?: string | null
  reference_doctype?: string | null
  reference_docname?: string | null
  send_reminder?: WireCheck | null
  all_day?: WireCheck | null
  owner?: string | null
  creation?: string | null
  modified?: string | null
  event_participants?: EventParticipantWire[] | null
  [key: string]: unknown
}

export interface FileWire {
  name: string
  file_name?: string | null
  file_url?: string | null
  is_private?: WireCheck | boolean | null
  file_size?: number | string | null
  file_type?: string | null
  attached_to_doctype?: string | null
  attached_to_name?: string | null
  attached_to_field?: string | null
  folder?: string | null
  creation?: string | null
  owner?: string | null
}

export interface NotificationLogWire {
  name: string
  subject?: string | null
  title?: string | null
  type?: string | null
  document_type?: string | null
  document_name?: string | null
  from_user?: string | null
  for_user?: string | null
  read?: WireCheck | boolean | null
  creation?: string | null
  email_content?: string | null
  link?: string | null
}

export interface TimesheetDetailWire {
  name: string
  parent?: string | null
  parenttype?: string | null
  parentfield?: string | null
  idx?: number | null
  activity_type?: string | null
  from_time?: string | null
  to_time?: string | null
  hours?: number | string | null
  description?: string | null
  project?: string | null
  task?: string | null
  completed?: WireCheck | null
  is_billable?: WireCheck | null
  [key: string]: unknown
}

export interface TimesheetWire {
  name: string
  employee?: string | null
  employee_name?: string | null
  user?: string | null
  owner?: string | null
  docstatus?: WireDocstatus | null
  status?: string | null
  start_date?: string | null
  end_date?: string | null
  parent_project?: string | null
  company?: string | null
  modified?: string | null
  creation?: string | null
  time_logs?: TimesheetDetailWire[] | null
  [key: string]: unknown
}

export interface UserWire {
  name: string
  full_name?: string | null
  user_image?: string | null
  enabled?: WireCheck | boolean | null
  user_type?: string | null
  email?: string | null
  roles?: Array<{ role: string }> | null
  [key: string]: unknown
}

export interface SearchLinkWire {
  value: string
  label?: string | null
  description?: string | null
}

/** Permission Manager row (Custom DocPerm or standard DocPerm). */
export interface DocPermWire {
  name?: string
  doctype?: string
  parent?: string
  role: string
  permlevel?: number | string | null
  if_owner?: WireCheck | null
  select?: WireCheck | null
  read?: WireCheck | null
  write?: WireCheck | null
  create?: WireCheck | null
  delete?: WireCheck | null
  submit?: WireCheck | null
  cancel?: WireCheck | null
  amend?: WireCheck | null
  report?: WireCheck | null
  export?: WireCheck | null
  import?: WireCheck | null
  share?: WireCheck | null
  print?: WireCheck | null
  email?: WireCheck | null
  [key: string]: unknown
}

export interface PropertySetterWire {
  name?: string
  doctype_or_field: 'DocType' | 'DocField' | 'DocType Link' | 'DocType Action' | 'DocType State'
  doc_type: string
  field_name?: string | null
  property: string
  property_type?: string | null
  value?: string | null
}

export interface UserPermissionWire {
  name: string
  user: string
  allow: string
  for_value: string
  apply_to_all_doctypes?: WireCheck | null
  is_default?: WireCheck | null
  applicable_for?: string | null
}

export interface UserInfoWire {
  fullname?: string
  image?: string | null
  name?: string
  email?: string
}

export type UserInfoMap = Record<string, UserInfoWire>

// ---------------------------------------------------------------------------
// Primitive parsers
// ---------------------------------------------------------------------------

/** `_assign` JSON string (`["a","b"]`, `""`, `null`) → user ids. */
export function parseAssign(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string' && v.trim() !== '')
  if (typeof value !== 'string' || !value.trim()) return []
  try {
    const parsed: unknown = JSON.parse(value)
    if (Array.isArray(parsed)) return parsed.filter((v): v is string => typeof v === 'string' && v.trim() !== '').map((v) => v.trim())
  } catch {
    /* fall through: some installs store a comma list */
  }
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

export function serializeAssign(users: string[]): string {
  return users.length === 0 ? '' : JSON.stringify(users)
}

/** `_user_tags` `"a,b"` (tolerate a leading comma / spaces) → tags. */
export function parseTags(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string').map((s) => s.trim()).filter(Boolean)
  if (typeof value !== 'string') return []
  const out: string[] = []
  for (const raw of value.split(',')) {
    const t = raw.trim()
    if (t && !out.includes(t)) out.push(t)
  }
  return out
}

export function serializeTags(tags: string[]): string {
  return tags.map((t) => t.trim()).filter(Boolean).join(',')
}

/** `depends_on` child rows → task names (de-duplicated, order kept). */
export function parseDependsOn(rows: unknown): string[] {
  if (!Array.isArray(rows)) return []
  const out: string[] = []
  for (const r of rows) {
    const task = r && typeof r === 'object' ? (r as TaskDependsOnWire).task : typeof r === 'string' ? r : null
    if (task && !out.includes(task)) out.push(task)
  }
  return out
}

export function dependsOnRows(tasks: string[]): TaskDependsOnWire[] {
  const seen = new Set<string>()
  const out: TaskDependsOnWire[] = []
  for (const t of tasks) {
    const v = t.trim()
    if (v && !seen.has(v)) {
      seen.add(v)
      out.push({ task: v })
    }
  }
  return out
}

export function toWireCheck(value: boolean | number | null | undefined): WireCheck {
  return value === true || value === 1 ? 1 : 0
}

const TASK_STATUSES: readonly string[] = ['Open', 'Working', 'Pending Review', 'Overdue', 'Completed', 'Cancelled']
const TASK_PRIORITIES: readonly string[] = ['Low', 'Medium', 'High', 'Urgent']

export function toTaskStatus(value: unknown): TaskStatus {
  return typeof value === 'string' && TASK_STATUSES.includes(value) ? (value as TaskStatus) : 'Open'
}

export function toTaskPriority(value: unknown): TaskPriority {
  return typeof value === 'string' && TASK_PRIORITIES.includes(value) ? (value as TaskPriority) : 'Medium'
}

// ---------------------------------------------------------------------------
// Task
// ---------------------------------------------------------------------------

export function toTask(w: TaskWire): Task {
  return {
    name: w.name,
    owner: w.owner ?? '',
    creation: wireDatetime(w.creation) ?? '',
    modified: wireDatetime(w.modified) ?? '',
    modified_by: w.modified_by ?? '',
    subject: w.subject ?? '',
    project: wireString(w.project),
    status: toTaskStatus(w.status),
    priority: toTaskPriority(w.priority),
    description: wireString(w.description),
    parent_task: wireString(w.parent_task),
    is_group: wireBool(w.is_group),
    is_milestone: wireBool(w.is_milestone),
    is_template: wireBool(w.is_template),
    exp_start_date: wireDatetime(w.exp_start_date),
    exp_end_date: wireDatetime(w.exp_end_date),
    expected_time: wireNumber(w.expected_time),
    progress: wireNumber(w.progress),
    completed_on: wireDate(w.completed_on),
    completed_by: wireString(w.completed_by),
    review_date: wireDate(w.review_date),
    closing_date: wireDate(w.closing_date),
    act_start_date: wireDate(w.act_start_date),
    act_end_date: wireDate(w.act_end_date),
    actual_time: wireNumber(w.actual_time),
    type: wireString(w.type),
    color: wireString(w.color),
    task_weight: wireNumber(w.task_weight),
    company: wireString(w.company),
    department: wireString(w.department),
    assignees: parseAssign(w._assign),
    tags: parseTags(w._user_tags),
    dependsOn: parseDependsOn(w.depends_on),
  }
}

const TASK_DATETIME_FIELDS: ReadonlySet<string> = new Set(['exp_start_date', 'exp_end_date'])
const TASK_DATE_FIELDS: ReadonlySet<string> = new Set(['completed_on', 'review_date', 'closing_date', 'act_start_date', 'act_end_date'])

/** Domain patch → `set_value` dict (only known writable fields; booleans → 0/1; dates normalised; `undefined` dropped). */
export function taskPatchToWire(patch: Partial<TaskFields>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of TASK_FIELD_KEYS) {
    if (!(key in patch)) continue
    const v = patch[key]
    if (v === undefined) continue
    if ((TASK_CHECK_FIELDS as readonly string[]).includes(key)) out[key] = toWireCheck(v as boolean | null)
    else if (TASK_DATETIME_FIELDS.has(key)) out[key] = v === null || v === '' ? null : (wireDatetime(v as string) ?? v)
    else if (TASK_DATE_FIELDS.has(key)) out[key] = v === null || v === '' ? null : (wireDate(v as string) ?? v)
    else out[key] = v
  }
  return out
}

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

export function toProjectUser(u: ProjectUserWire, users?: UserInfoMap): ProjectUser {
  const info = users?.[u.user]
  return {
    user: u.user,
    full_name: u.full_name ?? info?.fullname ?? u.user,
    email: u.email ?? info?.email ?? u.user,
    image: wireString(u.image ?? info?.image ?? null),
  }
}

const PROJECT_STATUSES: readonly string[] = ['Open', 'On hold', 'Completed', 'Cancelled']
const PCM: readonly string[] = ['Manual', 'Task Completion', 'Task Progress', 'Task Weight']

export function toProject(w: ProjectWire, users?: UserInfoMap): Project {
  const rows = Array.isArray(w.users) ? w.users.filter((u) => u && typeof u.user === 'string' && u.user) : []
  const members = rows.map((u) => toProjectUser(u, users))
  const priority = w.priority === 'Low' || w.priority === 'Medium' || w.priority === 'High' ? w.priority : null
  return {
    name: w.name,
    owner: w.owner ?? '',
    creation: wireDatetime(w.creation) ?? '',
    modified: wireDatetime(w.modified) ?? '',
    project_name: w.project_name ?? w.name,
    status: typeof w.status === 'string' && PROJECT_STATUSES.includes(w.status) ? (w.status as Project['status']) : 'Open',
    project_type: wireString(w.project_type),
    priority,
    percent_complete_method: typeof w.percent_complete_method === 'string' && PCM.includes(w.percent_complete_method) ? (w.percent_complete_method as Project['percent_complete_method']) : 'Task Completion',
    is_active: w.is_active === 'No' ? 'No' : 'Yes',
    expected_start_date: wireDate(w.expected_start_date),
    expected_end_date: wireDate(w.expected_end_date),
    actual_start_date: wireDate(w.actual_start_date),
    actual_end_date: wireDate(w.actual_end_date),
    actual_time: wireNumber(w.actual_time),
    percent_complete: wireNumber(w.percent_complete),
    notes: wireString(w.notes),
    company: wireString(w.company),
    department: wireString(w.department),
    users: members,
    memberIds: members.map((m) => m.user),
  }
}

const PROJECT_DATE_FIELDS: ReadonlySet<string> = new Set(['expected_start_date', 'expected_end_date'])

export function projectPatchToWire(patch: Partial<ProjectFields>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of PROJECT_FIELD_KEYS) {
    if (!(key in patch)) continue
    const v = patch[key]
    if (v === undefined) continue
    if (PROJECT_DATE_FIELDS.has(key)) out[key] = v === null || v === '' ? null : (wireDate(v as string) ?? v)
    else out[key] = v
  }
  return out
}

export function projectUserRows(users: string[]): Array<{ user: string }> {
  const seen = new Set<string>()
  const out: Array<{ user: string }> = []
  for (const u of users) {
    const v = u.trim()
    if (v && !seen.has(v)) {
      seen.add(v)
      out.push({ user: v })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export function toAppUser(w: UserWire): AppUser {
  return {
    name: w.name,
    full_name: w.full_name ?? w.name,
    user_image: wireString(w.user_image),
    enabled: w.enabled === undefined || w.enabled === null ? true : wireBool(w.enabled),
  }
}

export function searchLinkToAppUser(r: SearchLinkWire): AppUser {
  return { name: r.value, full_name: r.description ?? r.label ?? r.value, user_image: null, enabled: true }
}

// ---------------------------------------------------------------------------
// Comments / assignments / attachments / permissions
// ---------------------------------------------------------------------------

const COMMENT_TYPES: readonly string[] = [
  'Comment',
  'Like',
  'Info',
  'Label',
  'Workflow',
  'Created',
  'Submitted',
  'Cancelled',
  'Updated',
  'Deleted',
  'Assigned',
  'Assignment Completed',
  'Attachment',
  'Attachment Removed',
  'Shared',
  'Unshared',
  'Bot',
  'Relinked',
  'Edit',
]

export interface CommentContext {
  reference_doctype: string
  reference_name: string
  users?: UserInfoMap
}

export function toComment(w: CommentWire, ctx: CommentContext): Comment {
  const author = w.comment_email ?? w.owner ?? ''
  const info = ctx.users?.[author]
  const creation = wireDatetime(w.creation) ?? ''
  return {
    name: w.name,
    content: w.content ?? '',
    comment_email: author,
    comment_by: w.comment_by ?? info?.fullname ?? author,
    creation,
    modified: wireDatetime(w.modified) ?? creation,
    reference_doctype: w.reference_doctype ?? ctx.reference_doctype,
    reference_name: w.reference_name ?? ctx.reference_name,
    comment_type: typeof w.comment_type === 'string' && COMMENT_TYPES.includes(w.comment_type) ? (w.comment_type as CommentType) : 'Comment',
  }
}

export function toAssignmentStatus(value: unknown): AssignmentStatus {
  return value === 'Closed' || value === 'Cancelled' ? value : 'Open'
}

export function toAssignment(w: ToDoWire): Assignment {
  return {
    name: w.name,
    user: w.allocated_to ?? '',
    status: toAssignmentStatus(w.status),
    assigned_by: wireString(w.assigned_by),
    date: wireDate(w.date),
    creation: wireDatetime(w.creation) ?? undefined,
  }
}

/** docinfo `assignments` rows (`{name, owner, description, status}`; only open ToDos). */
export function docinfoAssignment(row: { name: string; owner: string; status?: string | null }): Assignment {
  return { name: row.name, user: row.owner, status: toAssignmentStatus(row.status), assigned_by: null, date: null }
}

export function toAttachment(w: FileWire): Attachment {
  return {
    name: w.name,
    file_name: w.file_name ?? w.name,
    file_url: w.file_url ?? '',
    is_private: wireBool(w.is_private) || (typeof w.file_url === 'string' && w.file_url.startsWith('/private')),
    file_size: wireNumber(w.file_size),
    creation: wireDatetime(w.creation) ?? undefined,
    owner: w.owner ?? undefined,
  }
}

const PERM_KEYS: ReadonlyArray<keyof DocPermissions> = ['read', 'write', 'create', 'delete', 'submit', 'cancel', 'amend', 'print', 'email', 'report', 'import', 'export', 'share']

export function toDocPermissions(w: Record<string, unknown> | null | undefined): DocPermissions {
  const out = {} as DocPermissions
  for (const k of PERM_KEYS) out[k] = wireBool(w?.[k])
  return out
}

// ---------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------

export type SiteDateFormat = 'dd-mm-yyyy' | 'mm-dd-yyyy' | 'yyyy-mm-dd' | 'dd/mm/yyyy' | 'mm/dd/yyyy' | 'dd.mm.yyyy'

/** The live site's System Settings `date_format` (LIVE_SITE_FACTS). */
export const DEFAULT_SITE_DATE_FORMAT: SiteDateFormat = 'dd-mm-yyyy'

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?$/

/**
 * Normalise a display-formatted date/datetime (`24-10-2026`, `24-10-2026 18:30:00`)
 * to ISO (`2026-10-24`, `2026-10-24 18:30:00`). Returns null when the value is
 * not a date in the given format (callers keep the original then).
 */
export function normalizeDisplayDate(value: string, format: SiteDateFormat = DEFAULT_SITE_DATE_FORMAT): string | null {
  const v = value.trim()
  if (!v) return null
  const iso = ISO_DATE_RE.exec(v)
  if (iso) {
    const [, y, m, d, hh, mm, ss] = iso
    return hh ? `${y}-${m}-${d} ${hh}:${mm}:${ss ?? '00'}` : `${y}-${m}-${d}`
  }
  const sep = format.includes('/') ? '/' : format.includes('.') ? '.' : '-'
  const esc = sep === '.' ? '\\.' : sep
  const re = new RegExp(`^(\\d{1,4})${esc}(\\d{1,2})${esc}(\\d{1,4})(?: (\\d{1,2}):(\\d{2})(?::(\\d{2}))?)?$`)
  const m = re.exec(v)
  if (!m) return null
  const [, a, b, c, hh, mm, ss] = m
  let y: string
  let mo: string
  let d: string
  const order = format.replace(/[/.]/g, '-')
  if (order === 'yyyy-mm-dd') {
    y = a!
    mo = b!
    d = c!
  } else if (order === 'mm-dd-yyyy') {
    mo = a!
    d = b!
    y = c!
  } else {
    d = a!
    mo = b!
    y = c!
  }
  if (y.length !== 4) return null
  const month = Number(mo)
  const day = Number(d)
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return hh ? `${date} ${hh.padStart(2, '0')}:${mm}:${ss ?? '00'}` : date
}

function normalizeVersionValue(value: unknown, format: SiteDateFormat): VersionValue {
  if (value === undefined || value === null) return null
  if (typeof value === 'boolean' || typeof value === 'number') return value
  if (typeof value === 'string') {
    if (value === '') return null
    return normalizeDisplayDate(value, format) ?? value
  }
  return JSON.stringify(value)
}

export function parseVersionData(data: unknown): VersionDataWire {
  if (!data) return {}
  if (typeof data === 'object') return data as VersionDataWire
  if (typeof data === 'string') {
    try {
      const parsed: unknown = JSON.parse(data)
      return parsed && typeof parsed === 'object' ? (parsed as VersionDataWire) : {}
    } catch {
      return {}
    }
  }
  return {}
}

/**
 * Version row → `VersionEntry`. `changed` values are normalised (display dates → ISO);
 * child-table `added`/`removed` rows on `depends_on` are folded into a
 * `depends_on` change so dependency edits show in the timeline.
 */
export function toVersionEntry(w: VersionWire, format: SiteDateFormat = DEFAULT_SITE_DATE_FORMAT, docname?: string): VersionEntry {
  const data = parseVersionData(w.data)
  const changed: VersionChange[] = []
  for (const row of data.changed ?? []) {
    if (!Array.isArray(row) || typeof row[0] !== 'string') continue
    changed.push([row[0], normalizeVersionValue(row[1], format), normalizeVersionValue(row[2], format)])
  }
  for (const row of data.added ?? []) {
    if (!Array.isArray(row) || typeof row[0] !== 'string') continue
    const child = row[1] && typeof row[1] === 'object' ? row[1] : {}
    const label = typeof child.task === 'string' ? child.task : typeof child.user === 'string' ? child.user : JSON.stringify(child)
    changed.push([row[0], null, label])
  }
  for (const row of data.removed ?? []) {
    if (!Array.isArray(row) || typeof row[0] !== 'string') continue
    const child = row[1] && typeof row[1] === 'object' ? row[1] : {}
    const label = typeof child.task === 'string' ? child.task : typeof child.user === 'string' ? child.user : JSON.stringify(child)
    changed.push([row[0], label, null])
  }
  return {
    name: w.name,
    owner: w.owner ?? '',
    creation: wireDatetime(w.creation) ?? '',
    docname: w.docname ?? docname ?? '',
    changed,
  }
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export function toNotification(w: NotificationLogWire): AppNotification {
  return {
    name: w.name,
    subject: w.subject ?? w.title ?? '',
    type: w.type ?? 'Alert',
    document_type: wireString(w.document_type),
    document_name: wireString(w.document_name),
    from_user: wireString(w.from_user),
    read: wireBool(w.read),
    creation: wireDatetime(w.creation) ?? '',
  }
}

// ---------------------------------------------------------------------------
// Meetings (Event)
// ---------------------------------------------------------------------------

const MEETING_STATUSES: readonly string[] = ['Open', 'Completed', 'Closed', 'Cancelled']

export function toMeeting(w: EventWire): Meeting {
  const participants: string[] = []
  for (const p of w.event_participants ?? []) {
    const id = p.reference_doctype === 'User' ? p.reference_docname : (p.email ?? null)
    if (id && !participants.includes(id)) participants.push(id)
  }
  return {
    name: w.name,
    subject: w.subject ?? '',
    starts_on: wireDatetime(w.starts_on) ?? '',
    ends_on: wireDatetime(w.ends_on),
    status: typeof w.status === 'string' && MEETING_STATUSES.includes(w.status) ? (w.status as MeetingStatus) : 'Open',
    description: wireString(w.description),
    project: w.reference_doctype === 'Project' ? wireString(w.reference_docname) : null,
    participants,
    owner: w.owner ?? undefined,
    creation: wireDatetime(w.creation) ?? undefined,
  }
}

export function participantRows(users: string[]): EventParticipantWire[] {
  const seen = new Set<string>()
  const out: EventParticipantWire[] = []
  for (const u of users) {
    const v = u.trim()
    if (v && !seen.has(v)) {
      seen.add(v)
      out.push({ reference_doctype: 'User', reference_docname: v, email: v })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Timesheets
// ---------------------------------------------------------------------------

export function toTimeEntry(row: TimesheetDetailWire, sheet: Pick<TimesheetWire, 'name' | 'employee' | 'user' | 'owner' | 'docstatus' | 'start_date'>): TimeEntry {
  const from = wireDatetime(row.from_time)
  const docstatus = sheet.docstatus === 1 || sheet.docstatus === 2 ? sheet.docstatus : 0
  return {
    name: sheet.name,
    row: row.name,
    task: wireString(row.task),
    project: wireString(row.project),
    hours: wireNumber(row.hours),
    from_time: from,
    to_time: wireDatetime(row.to_time),
    description: wireString(row.description),
    user: sheet.user ?? sheet.owner ?? '',
    employee: wireString(sheet.employee),
    date: wireDate(from) ?? wireDate(sheet.start_date) ?? '',
    activity_type: wireString(row.activity_type),
    docstatus,
  }
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export function toPermRow(w: DocPermWire, doctype: string): PermRow {
  return {
    doctype: w.parent ?? doctype,
    role: w.role,
    permlevel: wireNumber(w.permlevel),
    read: wireBool(w.read),
    write: wireBool(w.write),
    create: wireBool(w.create),
    delete: wireBool(w.delete),
    submit: wireBool(w.submit),
    cancel: wireBool(w.cancel),
    amend: wireBool(w.amend),
    report: wireBool(w.report),
    export: wireBool(w.export),
    import: wireBool(w.import),
    share: wireBool(w.share),
    print: wireBool(w.print),
    email: wireBool(w.email),
    if_owner: wireBool(w.if_owner),
    custom: w.doctype === 'Custom DocPerm',
  }
}

export function toUserPerm(w: UserPermissionWire): UserPerm {
  return {
    name: w.name,
    user: w.user,
    allow: w.allow,
    for_value: w.for_value,
    apply_to_all_doctypes: w.apply_to_all_doctypes === undefined || w.apply_to_all_doctypes === null ? true : wireBool(w.apply_to_all_doctypes),
    is_default: wireBool(w.is_default),
  }
}

export function trackChangesPropertySetter(docType: string): PropertySetterWire & { doctype: 'Property Setter' } {
  return {
    doctype: 'Property Setter',
    doctype_or_field: 'DocType',
    doc_type: docType,
    property: 'track_changes',
    property_type: 'Check',
    value: '1',
  }
}
