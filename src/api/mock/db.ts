/**
 * In-memory demo database + localStorage persistence (ARCHITECTURE §10).
 * Every localStorage access is guarded; a missing/blocked storage simply
 * means the demo is not persisted.
 */
import type {
  AppNotification,
  AppUser,
  AssignmentStatus,
  Attachment,
  Comment,
  Meeting,
  PermRow,
  Project,
  Task,
  TimeEntry,
  UserPerm,
  VersionEntry,
} from '@/domain/types'
import { DEMO_STORAGE_KEY } from '@/domain/constants'

export const DB_KEY = DEMO_STORAGE_KEY
export const SESSION_KEY = 'manna-projects.demo.session'
/** Bump when the seed shape changes so stale demo blobs are rebuilt. */
export const DB_VERSION = 4

export interface MockUser extends AppUser {
  roles: string[]
  employee: string | null
  /** Job title shown in the user switcher. */
  title: string
}

export interface MockSpace {
  name: string
  description: string | null
}

export type ProjectRow = Omit<Project, 'memberIds'>

export interface ToDoRow {
  name: string
  reference_name: string
  allocated_to: string
  assigned_by: string | null
  status: AssignmentStatus
  date: string | null
  description: string
  creation: string
  modified: string
}

export interface VersionRow extends VersionEntry {
  ref_doctype: 'Task' | 'Project'
}

export interface FileRow extends Attachment {
  attached_to: string
}

export interface NotificationRow extends AppNotification {
  for_user: string
  email_content: string | null
}

export interface EventRow extends Meeting {
  event_category: 'Meeting'
  event_type: 'Public' | 'Private'
  send_reminder: boolean
}

export interface FollowRow {
  user: string
  task: string
}

export interface AdminState {
  taskTrackChanges: boolean
  projectTrackChanges: boolean
  perms: PermRow[]
  userPerms: UserPerm[]
}

export interface MockDb {
  version: number
  /** The `today` the seed was generated for. */
  seededOn: string
  users: MockUser[]
  spaces: MockSpace[]
  projects: ProjectRow[]
  tasks: Task[]
  todos: ToDoRow[]
  comments: Comment[]
  versions: VersionRow[]
  files: FileRow[]
  timeEntries: TimeEntry[]
  notifications: NotificationRow[]
  events: EventRow[]
  follows: FollowRow[]
  /** user → key → value */
  settings: Record<string, Record<string, unknown>>
  tags: string[]
  admin: AdminState
  counters: Record<string, number>
  lastOverdueFlip: string | null
}

export function emptyDb(today: string): MockDb {
  return {
    version: DB_VERSION,
    seededOn: today,
    users: [],
    spaces: [],
    projects: [],
    tasks: [],
    todos: [],
    comments: [],
    versions: [],
    files: [],
    timeEntries: [],
    notifications: [],
    events: [],
    follows: [],
    settings: {},
    tags: [],
    admin: { taskTrackChanges: true, projectTrackChanges: true, perms: [], userPerms: [] },
    counters: {},
    lastOverdueFlip: null,
  }
}

// ---------------------------------------------------------------------------
// Naming (mirrors ERPNext autoname patterns)
// ---------------------------------------------------------------------------

export type NameSeries = 'task' | 'project' | 'timesheet' | 'event' | 'comment' | 'version' | 'todo' | 'notification' | 'file' | 'row' | 'userperm'

export function nextName(db: MockDb, series: NameSeries, year: string): string {
  const n = (db.counters[series] ?? 0) + 1
  db.counters[series] = n
  switch (series) {
    case 'task':
      return `TASK-${year}-${String(n).padStart(5, '0')}`
    case 'project':
      return `PROJ-${String(n).padStart(4, '0')}`
    case 'timesheet':
      return `TS-${year}-${String(n).padStart(5, '0')}`
    case 'event':
      return `EV${String(n).padStart(5, '0')}`
    case 'comment':
      return `c${String(n).padStart(9, '0')}`
    case 'version':
      return `v${String(n).padStart(9, '0')}`
    case 'todo':
      return `td${String(n).padStart(8, '0')}`
    case 'notification':
      return `nl${String(n).padStart(8, '0')}`
    case 'file':
      return `f${String(n).padStart(9, '0')}`
    case 'row':
      return `r${String(n).padStart(9, '0')}`
    case 'userperm':
      return `up${String(n).padStart(8, '0')}`
    default:
      return `${series}-${n}`
  }
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** `window.localStorage` when available and usable, else null. */
export function getLocalStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const probe = '__manna_probe__'
    window.localStorage.setItem(probe, '1')
    window.localStorage.removeItem(probe)
    return window.localStorage
  } catch {
    return null
  }
}

export function loadDb(storage: StorageLike | null): MockDb | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(DB_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<MockDb> | null
    if (!parsed || typeof parsed !== 'object' || parsed.version !== DB_VERSION) return null
    if (!Array.isArray(parsed.tasks) || !Array.isArray(parsed.users)) return null
    return { ...emptyDb(parsed.seededOn ?? ''), ...parsed } as MockDb
  } catch {
    return null
  }
}

export function saveDb(storage: StorageLike | null, db: MockDb): boolean {
  if (!storage) return false
  try {
    storage.setItem(DB_KEY, JSON.stringify(db))
    return true
  } catch {
    return false
  }
}

export function clearDb(storage: StorageLike | null): void {
  if (!storage) return
  try {
    storage.removeItem(DB_KEY)
  } catch {
    /* ignore */
  }
}

export function loadSession(storage: StorageLike | null): string | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { user?: string } | null
    return parsed?.user ?? null
  } catch {
    return null
  }
}

export function saveSession(storage: StorageLike | null, user: string | null): void {
  if (!storage) return
  try {
    if (user) storage.setItem(SESSION_KEY, JSON.stringify({ user }))
    else storage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }
}

/** Structured clone that works for our plain-JSON records. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
