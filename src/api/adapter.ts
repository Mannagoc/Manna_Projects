/**
 * `DataAdapter` — the domain-level API both adapters implement
 * (ARCHITECTURE §9). The UI and the query hooks only ever talk to this.
 */
import type {
  AdapterMode,
  AppNotification,
  AppUser,
  ApplyResult,
  Attachment,
  Comment,
  Diagnostics,
  Meeting,
  MeetingQuery,
  NewMeeting,
  NewProject,
  NewTask,
  NewTimeEntry,
  PermRow,
  PermissionPlan,
  Project,
  ProjectFields,
  ProjectQuery,
  SearchHit,
  SessionUser,
  Space,
  Task,
  TaskDetail,
  TaskFields,
  TaskQuery,
  TaskStatus,
  TimeEntry,
  TimeQuery,
  UserPerm,
  VersionEntry,
} from '@/domain/types'

export type AdapterErrorCode =
  | 'AuthenticationError'
  | 'PermissionError'
  | 'ValidationError'
  | 'DoesNotExistError'
  | 'LinkExistsError'
  | 'CircularReferenceError'
  | 'TimestampMismatchError'
  | 'DuplicateEntryError'
  | 'MandatoryError'
  | 'NotImplemented'
  | 'NetworkError'
  | (string & {})

export interface AdapterErrorOptions {
  /** HTTP status (401, 403, 404, 409, 417, 500, …). */
  status?: number
  /** Frappe `exc_type` or an app-level code. */
  code?: AdapterErrorCode
  /** Human sentences from `_server_messages`. */
  serverMessages?: string[]
  /** Task/document the error refers to (e.g. the blocking dependency). */
  ref?: string
  cause?: unknown
}

export class AdapterError extends Error {
  status?: number
  code?: AdapterErrorCode
  serverMessages: string[]
  ref?: string

  constructor(message: string, opts: AdapterErrorOptions = {}) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined)
    this.name = 'AdapterError'
    this.status = opts.status
    this.code = opts.code
    this.serverMessages = opts.serverMessages ?? []
    this.ref = opts.ref
  }

  get isAuth(): boolean {
    return this.status === 401 || this.code === 'AuthenticationError'
  }

  get isPermission(): boolean {
    return this.status === 403 || this.code === 'PermissionError'
  }

  get isValidation(): boolean {
    return this.status === 417 || this.code === 'ValidationError'
  }

  get isNotFound(): boolean {
    return this.status === 404 || this.code === 'DoesNotExistError'
  }
}

export function isAdapterError(e: unknown): e is AdapterError {
  return e instanceof AdapterError || (typeof e === 'object' && e !== null && (e as { name?: string }).name === 'AdapterError')
}

/** Best human message for any thrown value. */
export function errorMessage(e: unknown, fallback = 'Something went wrong'): string {
  if (isAdapterError(e)) return e.serverMessages[0] ?? e.message ?? fallback
  if (e instanceof Error) return e.message || fallback
  if (typeof e === 'string') return e
  return fallback
}

export interface AuthAdapter {
  login(email: string, password: string): Promise<SessionUser>
  logout(): Promise<void>
  restore(): Promise<SessionUser | null>
}

export interface UsersAdapter {
  list(): Promise<AppUser[]>
  me(): Promise<SessionUser>
}

export interface SpacesAdapter {
  /** Project Types. */
  list(): Promise<Space[]>
  create(name: string): Promise<Space>
}

export interface ProjectsAdapter {
  list(q?: ProjectQuery): Promise<Project[]>
  get(name: string): Promise<Project>
  create(input: NewProject): Promise<Project>
  update(name: string, patch: Partial<ProjectFields>): Promise<Project>
  setMembers(name: string, users: string[]): Promise<Project>
  delete(name: string): Promise<void>
}

export interface TasksAdapter {
  list(q: TaskQuery): Promise<Task[]>
  /** task + comments + versions + assignments + attachments + permissions + tags + time entries. */
  get(name: string): Promise<TaskDetail>
  create(input: NewTask): Promise<Task>
  update(name: string, patch: Partial<TaskFields>, opts?: { comment?: string }): Promise<Task>
  bulkUpdate(names: string[], patch: Partial<TaskFields>): Promise<Task[]>
  /** ARCHITECTURE §6 transition rules + completion comment. */
  setStatus(name: string, status: TaskStatus): Promise<Task>
  /** Posts the "Due date moved" comment when the task already had a due date. */
  setDue(name: string, due: string | null, reason?: string): Promise<Task>
  assign(name: string, users: string[]): Promise<Task>
  unassign(name: string, user: string): Promise<Task>
  setDependencies(name: string, dependsOn: string[]): Promise<Task>
  delete(name: string): Promise<void>
  versions(name: string): Promise<VersionEntry[]>
  /** Batch for reports (PM). */
  versionsFor(names: string[]): Promise<Record<string, VersionEntry[]>>
  /** ToDo-based historical assignees, best-effort. */
  assignmentHistory(names: string[]): Promise<Record<string, string[]>>
}

export interface CommentsAdapter {
  list(task: string): Promise<Comment[]>
  add(task: string, html: string): Promise<Comment>
  update(id: string, html: string): Promise<Comment>
  remove(id: string): Promise<void>
}

export interface TagsAdapter {
  list(): Promise<string[]>
  add(task: string, tag: string): Promise<void>
  remove(task: string, tag: string): Promise<void>
}

export interface FilesAdapter {
  upload(task: string, file: File): Promise<Attachment>
  remove(fileName: string): Promise<void>
}

export interface TimeAdapter {
  list(q: TimeQuery): Promise<TimeEntry[]>
  add(e: NewTimeEntry): Promise<TimeEntry>
  /** `id` is the Timesheet Detail row name. */
  remove(id: string): Promise<void>
}

export interface NotificationsAdapter {
  list(): Promise<AppNotification[]>
  markRead(id: string): Promise<void>
  markAllRead(): Promise<void>
}

export interface MeetingsAdapter {
  list(q: MeetingQuery): Promise<Meeting[]>
  get(id: string): Promise<Meeting>
  create(m: NewMeeting): Promise<Meeting>
  update(id: string, patch: Partial<Omit<Meeting, 'name'>>): Promise<Meeting>
}

export interface FollowAdapter {
  is(task: string): Promise<boolean>
  set(task: string, on: boolean): Promise<void>
}

export interface SettingsAdapter {
  /** Per-user key/value (user_settings on ERPNext, localStorage in the mock). */
  get<T>(key: string): Promise<T | null>
  set<T>(key: string, value: T): Promise<void>
}

export interface AdminAdapter {
  diagnostics(): Promise<Diagnostics>
  permissions(doctype: string): Promise<PermRow[]>
  applyPermissionPlan(plan: PermissionPlan): Promise<ApplyResult>
  ensureTrackChanges(): Promise<void>
  userPermissions(user?: string): Promise<UserPerm[]>
  setUserPermission(user: string, project: string, on: boolean): Promise<void>
}

export interface DataAdapter {
  mode: AdapterMode
  auth: AuthAdapter
  users: UsersAdapter
  spaces: SpacesAdapter
  projects: ProjectsAdapter
  tasks: TasksAdapter
  comments: CommentsAdapter
  tags: TagsAdapter
  files: FilesAdapter
  time: TimeAdapter
  notifications: NotificationsAdapter
  meetings: MeetingsAdapter
  follow: FollowAdapter
  settings: SettingsAdapter
  admin: AdminAdapter
  search(text: string): Promise<SearchHit[]>
}
