/**
 * In-browser `DataAdapter` over the demo database (ARCHITECTURE §10).
 *
 * Reproduces the ERPNext v16 semantics listed in LIVE_SITE_FACTS, as corrected
 * by ARCHITECTURE §14:
 *  - nightly "Overdue" flip for past-due open tasks (run on load, once a day);
 *    a client-sent Overdue is reverted unless really past due (§14.6)
 *  - `_assign` cleared (ToDos closed/cancelled) when a task is Completed/Cancelled (§14.7)
 *  - `completed_on` filled on completion, cleared on reopen; the app sends
 *    `completed_by` + progress 100 (§14.2)
 *  - `act_start_date` / `act_end_date` / `actual_time` are never written by the
 *    app; they come from submitted timesheets only (§14.1)
 *  - Version entries (`changed: [field, old, new]`, child-table rows as
 *    added/removed, Project links by title) only while track_changes is on (§14.8, §14.9)
 *  - assignment + mention Notification Logs; assign/unassign need only read (§14.22)
 *  - dependency-completion check (a group task depends on its children, §14.5)
 *  - saving a task with an end date reschedules its dependants (§14.5)
 *  - Project.percent_complete recomputed; Open/Completed derived on every task
 *    save, only On hold / Cancelled stick; no manual Completed below 100% (§14.4)
 *  - Project users auto-added on assign (PM only)
 *  - comments: members cannot delete, not even their own (§14.20); tags need write (§14.23)
 *  - completion / due-date-moved comments in the exact §6 formats
 */
import type {
  AppNotification,
  AppUser,
  ApplyResult,
  Assignment,
  Attachment,
  Comment,
  Diagnostics,
  DocPermissions,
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
  VersionChange,
  VersionEntry,
} from '@/domain/types'
import {
  ADMIN_ROLES,
  DEFAULT_PRIORITY,
  DEFAULT_STATUS,
  DEMO_PASSWORD,
  PM_ROLES,
  PROJECT_FIELD_KEYS,
  TASK_FIELD_KEYS,
  colorForString,
  isClosedStatus,
  pickProjectFields,
  pickTaskFields,
} from '@/domain/constants'
import {
  addDays,
  dateOnly,
  diffDays,
  parseLooseDateTime,
  nowDateTime as realNow,
  toDateString,
  toDateTimeString,
  today as realToday,
} from '@/domain/dates'
import { completionComment, dueMovedComment, extractMentions } from '@/domain/comments'
import { AdapterError, type AuthAdapter, type DataAdapter } from '../adapter'
import {
  type EventRow,
  type MockDb,
  type MockUser,
  type ProjectRow,
  type StorageLike,
  clearDb,
  clone,
  getLocalStorage,
  loadDb,
  loadSession,
  nextName,
  saveDb,
  saveSession,
} from './db'
import { DEMO_COMPANY, buildSeed, demoLogins } from './seed'

export interface MockAdapterOptions {
  /** Simulated latency in ms (`0` disables; default 120–250). */
  latency?: number | [number, number]
  /** Storage for persistence; `'auto'` (default) uses localStorage when available; `null` keeps everything in memory. */
  storage?: StorageLike | null | 'auto'
  /** Clock override (tests). */
  now?: () => Date
  /** Seed override (tests). */
  seed?: (today: string) => MockDb
}

export interface DemoLogin {
  email: string
  full_name: string
  title: string
  canEdit: boolean
}

export interface MockAuthAdapter extends AuthAdapter {
  /** User switcher: sign in as any seeded user without a password. */
  loginAs(email: string): Promise<SessionUser>
  demoLogins(): DemoLogin[]
}

export interface MockAdapter extends DataAdapter {
  mode: 'mock'
  auth: MockAuthAdapter
  /** Rebuild the demo database from the seed (keeps the session). */
  reset(): Promise<void>
  /** Direct access to the live database (tests / devtools). */
  db(): MockDb
  /** `YYYY-MM-DD` of the adapter's clock. */
  today(): string
}

const PM_ROLE_SET = new Set(PM_ROLES)
const ADMIN_ROLE_SET = new Set(ADMIN_ROLES)

function toSessionUser(u: MockUser): SessionUser {
  return {
    name: u.name,
    full_name: u.full_name,
    user_image: u.user_image,
    enabled: u.enabled,
    roles: [...u.roles],
    canEdit: u.roles.some((r) => PM_ROLE_SET.has(r)),
    isAdmin: u.roles.some((r) => ADMIN_ROLE_SET.has(r)),
    employee: u.employee,
    mode: 'mock',
  }
}

function toAppUser(u: MockUser): AppUser {
  return { name: u.name, full_name: u.full_name, user_image: u.user_image, enabled: u.enabled }
}

function toProject(p: ProjectRow): Project {
  return { ...clone(p), memberIds: p.users.map((u) => u.user) }
}

function toMeeting(e: EventRow): Meeting {
  return {
    name: e.name,
    subject: e.subject,
    starts_on: e.starts_on,
    ends_on: e.ends_on,
    status: e.status,
    description: e.description,
    project: e.project,
    participants: [...e.participants],
    owner: e.owner,
    creation: e.creation,
  }
}

function normValue(v: unknown): VersionChange[1] {
  if (v === undefined || v === null) return null
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'number' || typeof v === 'string') return v
  return JSON.stringify(v)
}

function diffFields<T extends object>(before: T, after: T, keys: ReadonlyArray<keyof T>): VersionChange[] {
  const out: VersionChange[] = []
  for (const k of keys) {
    const a = normValue(before[k])
    const b = normValue(after[k])
    if (a !== b) out.push([String(k), a, b])
  }
  return out
}

/**
 * §14.1: `act_start_date` / `act_end_date` (and `actual_time`, which is not a
 * TaskFields key) are read-only, derived from submitted Timesheets. The app
 * never writes them, so the demo drops them from every create/update.
 */
const TIMESHEET_DERIVED_TASK_FIELDS = ['act_start_date', 'act_end_date'] as const

function writableTaskFields(patch: Partial<TaskFields>): Partial<TaskFields> {
  const out = pickTaskFields(patch)
  for (const k of TIMESHEET_DERIVED_TASK_FIELDS) delete out[k]
  return out
}

/** Statuses `reschedule_dependent_tasks` moves (§14.5, erpnext-behaviour §2). */
const RESCHEDULABLE: ReadonlySet<TaskStatus> = new Set<TaskStatus>(['Open', 'Working', 'Overdue'])

function validationError(message: string, ref?: string): AdapterError {
  return new AdapterError(message, { status: 417, code: 'ValidationError', serverMessages: [message], ref })
}

function permissionError(message = 'Not permitted'): AdapterError {
  return new AdapterError(message, { status: 403, code: 'PermissionError', serverMessages: [message] })
}

function notFound(doctype: string, name: string): AdapterError {
  return new AdapterError(`${doctype} ${name} not found`, { status: 404, code: 'DoesNotExistError' })
}

function sanitizeHtml(html: string): string {
  return html.replace(/<\s*(script|style|iframe|form|input|button)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '').replace(/\son\w+="[^"]*"/gi, '')
}

export function createMockAdapter(options: MockAdapterOptions = {}): MockAdapter {
  const storage: StorageLike | null = options.storage === undefined || options.storage === 'auto' ? getLocalStorage() : options.storage
  const seed = options.seed ?? buildSeed
  const now = options.now ?? (() => new Date())
  const latencyRange: [number, number] =
    options.latency === undefined ? [120, 250] : typeof options.latency === 'number' ? [options.latency, options.latency] : options.latency

  const todayStr = () => (options.now ? toDateString(now()) : realToday())
  const nowStr = () => (options.now ? toDateTimeString(now()) : realNow())
  const year = () => todayStr().slice(0, 4)

  let db: MockDb = loadDb(storage) ?? seed(todayStr())
  let currentUser: MockUser | null = null
  {
    const email = loadSession(storage)
    if (email) currentUser = db.users.find((u) => u.name === email) ?? null
  }

  // -------------------------------------------------------------------------
  // Infrastructure
  // -------------------------------------------------------------------------

  async function wait(): Promise<void> {
    const [min, max] = latencyRange
    if (max <= 0) return
    const ms = min + Math.random() * Math.max(0, max - min)
    await new Promise<void>((resolve) => setTimeout(resolve, ms))
  }

  function persist(): void {
    saveDb(storage, db)
  }

  function requireUser(): MockUser {
    if (!currentUser) throw new AdapterError('Not logged in', { status: 401, code: 'AuthenticationError' })
    return currentUser
  }

  function requireEdit(): MockUser {
    const u = requireUser()
    if (!toSessionUser(u).canEdit) throw permissionError('Not permitted: only a Projects Manager can make changes')
    return u
  }

  function requireAdmin(): MockUser {
    const u = requireUser()
    if (!toSessionUser(u).isAdmin) throw permissionError('Not permitted: System Manager role required')
    return u
  }

  function userById(id: string): MockUser | undefined {
    const key = id.trim().toLowerCase()
    return db.users.find((u) => u.name.toLowerCase() === key)
  }

  function fullName(id: string): string {
    return userById(id)?.full_name ?? id
  }

  function findTask(name: string): Task {
    const t = db.tasks.find((x) => x.name === name)
    if (!t) throw notFound('Task', name)
    return t
  }

  function findProject(name: string): ProjectRow {
    const p = db.projects.find((x) => x.name === name)
    if (!p) throw notFound('Project', name)
    return p
  }

  /** Link fields to Project are stored in Version data by project title, not name (§14.8). */
  function projectTitle(v: VersionChange[1]): VersionChange[1] {
    if (typeof v !== 'string' || !v) return v
    return db.projects.find((p) => p.name === v)?.project_name ?? v
  }

  /** No Version unless the doctype tracks changes (§14.9: off until the Setup wizard's Property Setter). */
  function writeVersion(ref: 'Task' | 'Project', docname: string, changed: VersionChange[], actor: string): void {
    if (changed.length === 0) return
    const enabled = ref === 'Task' ? db.admin.taskTrackChanges : db.admin.projectTrackChanges
    if (!enabled) return
    const data = changed.map<VersionChange>(([field, oldValue, newValue]) =>
      ref === 'Task' && field === 'project' ? [field, projectTitle(oldValue), projectTitle(newValue)] : [field, oldValue, newValue],
    )
    db.versions.push({ name: nextName(db, 'version', year()), ref_doctype: ref, docname, owner: actor, creation: nowStr(), changed: data })
  }

  /**
   * `populate_depends_on`: a subtask is appended to its parent's `depends_on`
   * and the parent is saved (a child-table `added` row in its Version, §14.5).
   */
  function addToParentDependsOn(parent: Task, child: string, actor: MockUser): void {
    if (parent.dependsOn.includes(child)) return
    parent.dependsOn.push(child)
    parent.modified = nowStr()
    parent.modified_by = actor.name
    writeVersion('Task', parent.name, [['depends_on', null, child]], actor.name)
  }

  /** `remove_from_previous_parent_depends_on` (old parent saved, `removed` row). */
  function removeFromParentDependsOn(parent: Task, child: string, actor: MockUser): void {
    if (!parent.dependsOn.includes(child)) return
    parent.dependsOn = parent.dependsOn.filter((d) => d !== child)
    parent.modified = nowStr()
    parent.modified_by = actor.name
    writeVersion('Task', parent.name, [['depends_on', child, null]], actor.name)
  }

  function addNotification(
    forUser: string,
    fromUser: string,
    type: 'Assignment' | 'Mention',
    docName: string,
    subject: string,
    emailContent: string | null = null,
  ): void {
    if (forUser === fromUser) return
    const target = userById(forUser)
    if (!target || !target.enabled) return
    db.notifications.push({
      name: nextName(db, 'notification', year()),
      subject,
      type,
      document_type: 'Task',
      document_name: docName,
      from_user: fromUser,
      for_user: target.name,
      read: false,
      creation: nowStr(),
      email_content: emailContent,
    })
  }

  function insertComment(task: Task, html: string, author: MockUser): Comment {
    const when = nowStr()
    const c: Comment = {
      name: nextName(db, 'comment', year()),
      content: sanitizeHtml(html),
      comment_email: author.name,
      comment_by: author.full_name,
      creation: when,
      modified: when,
      reference_doctype: 'Task',
      reference_name: task.name,
      comment_type: 'Comment',
    }
    db.comments.push(c)
    for (const mentioned of extractMentions(c.content)) {
      addNotification(
        mentioned,
        author.name,
        'Mention',
        task.name,
        `<b>${author.full_name}</b> mentioned you in a comment in <b>Task</b> <b class="subject-title">${task.subject}</b>`,
        c.content,
      )
    }
    return c
  }

  /** ToDo.update_in_reference: `_assign` = open allocations. */
  function recomputeAssign(task: Task): void {
    task.assignees = db.todos
      .filter((t) => t.reference_name === task.name && t.status === 'Open' && t.allocated_to)
      .map((t) => t.allocated_to)
      .filter((v, i, arr) => arr.indexOf(v) === i)
  }

  /** Project.update_percent_complete (non-Manual methods) + automatic Open/Completed status. */
  function updateProject(name: string | null): void {
    if (!name) return
    const p = db.projects.find((x) => x.name === name)
    if (!p) return
    if (p.percent_complete_method === 'Manual') return
    const tasks = db.tasks.filter((t) => t.project === name)
    if (tasks.length === 0) {
      p.percent_complete = 0
    } else if (p.percent_complete_method === 'Task Progress') {
      const sum = tasks.reduce((s, t) => s + (isClosedStatus(t.status) ? 100 : t.progress || 0), 0)
      p.percent_complete = Math.round((sum / tasks.length) * 100) / 100
    } else if (p.percent_complete_method === 'Task Weight') {
      const weights = tasks.reduce((s, t) => s + (t.task_weight || 0), 0)
      const sum = tasks.reduce((s, t) => s + (isClosedStatus(t.status) ? 100 : t.progress || 0) * (weights > 0 ? t.task_weight || 0 : 1), 0)
      p.percent_complete = Math.round((sum / (weights > 0 ? weights : tasks.length)) * 100) / 100
    } else {
      const closed = tasks.filter((t) => isClosedStatus(t.status)).length
      p.percent_complete = Math.round((closed / tasks.length) * 10000) / 100
    }
    if (p.status === 'Cancelled' || p.status === 'On hold') return
    p.status = p.percent_complete === 100 && tasks.length > 0 ? 'Completed' : 'Open'
  }

  /** The nightly scheduler (`set_tasks_as_overdue`), run on load and once per day. */
  function flipOverdue(force = false): void {
    const today = todayStr()
    if (!force && db.lastOverdueFlip && dateOnly(db.lastOverdueFlip) === today) return
    const touched = new Set<string>()
    for (const t of db.tasks) {
      if (isClosedStatus(t.status) || t.is_template) continue
      if (t.status === 'Pending Review' && t.review_date && t.review_date > today) continue
      const due = dateOnly(t.exp_end_date)
      if (due && due < today && t.status !== 'Overdue') {
        t.status = 'Overdue' // db_set: `modified` untouched, no Version
        if (t.project) touched.add(t.project)
      }
    }
    for (const p of touched) updateProject(p)
    db.lastOverdueFlip = nowStr()
    persist()
  }

  function ensureProjectUser(projectName: string | null, userId: string): void {
    if (!projectName) return
    const p = db.projects.find((x) => x.name === projectName)
    const u = userById(userId)
    if (!p || !u) return
    if (p.users.some((pu) => pu.user === u.name)) return
    p.users.push({ user: u.name, full_name: u.full_name, email: u.name, image: u.user_image })
    p.modified = nowStr()
  }

  function assignUsers(task: Task, users: string[], actor: MockUser): void {
    const today = todayStr()
    for (const raw of users) {
      const u = userById(raw)
      if (!u) throw validationError(`User ${raw} does not exist`)
      if (!u.enabled) throw validationError(`User ${u.full_name} is disabled`)
      const open = db.todos.find((t) => t.reference_name === task.name && t.allocated_to === u.name && t.status === 'Open')
      if (open) continue // "Already in the following Users ToDo list"
      const when = nowStr()
      db.todos.push({
        name: nextName(db, 'todo', year()),
        reference_name: task.name,
        allocated_to: u.name,
        assigned_by: actor.name,
        status: 'Open',
        date: dateOnly(task.exp_end_date) ?? today,
        description: task.subject,
        creation: when,
        modified: when,
      })
      addNotification(
        u.name,
        actor.name,
        'Assignment',
        task.name,
        `<b>${actor.full_name}</b> assigned a new task <b>Task</b> <b class="subject-title">${task.subject}</b> to you`,
      )
      // §6: the assignee joins Project.users — PM only (the table is permlevel 1; a member's write is dropped)
      if (toSessionUser(actor).canEdit) ensureProjectUser(task.project, u.name)
    }
    recomputeAssign(task)
  }

  function closeAssignments(task: Task, status: 'Closed' | 'Cancelled'): void {
    const when = nowStr()
    for (const t of db.todos) {
      if (t.reference_name === task.name && t.status === 'Open') {
        t.status = status
        t.modified = when
      }
    }
    recomputeAssign(task)
  }

  function checkCircular(taskName: string, dependsOn: string[]): void {
    const seen = new Set<string>()
    const stack = [...dependsOn]
    let depth = 0
    while (stack.length > 0 && depth < 500) {
      depth++
      const cur = stack.pop()!
      if (cur === taskName) throw new AdapterError('Circular Reference Error', { status: 417, code: 'CircularReferenceError' })
      if (seen.has(cur)) continue
      seen.add(cur)
      const t = db.tasks.find((x) => x.name === cur)
      if (t) stack.push(...t.dependsOn)
    }
  }

  /** Datetime comparison key (`YYYY-MM-DD HH:mm:ss`; a bare date counts as midnight). */
  function dtKey(v: string | null | undefined): string | null {
    return v ? parseLooseDateTime(v) : null
  }

  /**
   * `reschedule_dependent_tasks` (§14.5): saving a task with an end date shifts
   * every task of the same project that depends on it (except its own group
   * parent) when the dependant is Open/Working/Overdue, has both expected dates
   * and starts before this end: new start = end + 1 day, duration kept. Each
   * dependant is saved in turn (Version, Overdue revert, its own dependants).
   */
  function rescheduleDependents(task: Task, actor: MockUser, seen: Set<string>): void {
    const end = dtKey(task.exp_end_date) ?? dtKey(task.act_end_date)
    if (!end || !task.project) return
    seen.add(task.name)
    const dependants = db.tasks.filter(
      (t) =>
        t.name !== task.name &&
        t.name !== task.parent_task &&
        t.project === task.project &&
        t.dependsOn.includes(task.name) &&
        RESCHEDULABLE.has(t.status) &&
        !seen.has(t.name),
    )
    for (const dep of dependants) {
      const start = dtKey(dep.exp_start_date)
      const finish = dtKey(dep.exp_end_date)
      if (!start || !finish || !(start < end)) continue
      const duration = diffDays(finish, start)
      if (duration < 0) continue
      const newStart = addDays(end, 1)
      saveTask(dep.name, { exp_start_date: newStart, exp_end_date: addDays(newStart, duration) }, actor, seen)
    }
  }

  /**
   * Task.validate + on_update, condensed. Returns the saved task (live row).
   */
  function saveTask(name: string, patch: Partial<TaskFields>, actor: MockUser, seen: Set<string> = new Set()): Task {
    const task = findTask(name)
    const before = clone(task)
    const today = todayStr()
    const clean = writableTaskFields(patch)
    Object.assign(task, clean)

    // rule 8: progress bounds
    if (task.progress < 0 || task.progress > 100) {
      Object.assign(task, before)
      throw validationError('Progress % for a task must be between 0 and 100.')
    }
    // rule 3: dates
    if (task.exp_start_date && task.exp_end_date && task.exp_start_date > task.exp_end_date) {
      Object.assign(task, before)
      throw validationError('Expected Start Date must be before Expected End Date')
    }
    // rule 16
    if (task.completed_on && task.completed_on > today) {
      Object.assign(task, before)
      throw validationError('Completed On cannot be greater than Today')
    }
    // rule 11: manual Overdue refused unless really overdue
    if (task.status === 'Overdue') {
      const due = dateOnly(task.exp_end_date)
      if (!due || !(due < today)) task.status = task.actual_time ? 'Working' : 'Open'
    }
    // rule 9
    if (task.status === 'Completed') task.progress = 100
    // rule 12/13: dependencies + close assignments on the transition to Completed
    if (task.status === 'Completed' && before.status !== 'Completed') {
      const blocking = task.dependsOn.filter((dep) => {
        const d = db.tasks.find((x) => x.name === dep)
        return d && !isClosedStatus(d.status)
      })
      if (blocking.length > 0) {
        Object.assign(task, before)
        throw validationError(
          `Cannot complete task ${task.name} as its dependant task ${blocking.join(', ')} are not completed / cancelled.`,
          blocking[0],
        )
      }
      if (!task.completed_on) task.completed_on = today // v16 fills it
      closeAssignments(task, 'Closed')
    }
    if (task.status === 'Cancelled' && before.status !== 'Cancelled') {
      closeAssignments(task, 'Cancelled')
    }
    // rule 14: reopen clears completion data
    if (before.status === 'Completed' && !isClosedStatus(task.status)) {
      task.completed_on = null
      task.completed_by = null
      if (!('progress' in clean)) task.progress = 0
    }
    // parent handling (ParentIsGroup + populate_depends_on + remove_from_previous_parent)
    if (task.parent_task !== before.parent_task) {
      if (task.parent_task === task.name) {
        Object.assign(task, before)
        throw validationError('A task cannot be its own parent')
      }
      const parent = task.parent_task ? db.tasks.find((x) => x.name === task.parent_task) : null
      if (task.parent_task) {
        if (!parent) {
          Object.assign(task, before)
          throw notFound('Task', task.parent_task)
        }
        if (parent.status === 'Completed' && !isClosedStatus(task.status)) {
          Object.assign(task, before)
          throw validationError(`Cannot add an open task under the completed task ${parent.name}`)
        }
      }
      if (before.parent_task) {
        const old = db.tasks.find((x) => x.name === before.parent_task)
        if (old) removeFromParentDependsOn(old, task.name, actor)
      }
      if (parent) {
        // the app makes the new parent a group first (ParentIsGroupError otherwise)
        if (!parent.is_group) {
          const pBefore = clone(parent)
          parent.is_group = true
          parent.modified = nowStr()
          parent.modified_by = actor.name
          writeVersion('Task', parent.name, diffFields(pBefore, parent, ['is_group']), actor.name)
        }
        addToParentDependsOn(parent, task.name, actor)
        if (!task.project) {
          task.project = parent.project
          task.company = parent.company
        }
      }
    }

    const changed = diffFields(before, task, TASK_FIELD_KEYS)
    if (changed.length > 0) {
      task.modified = nowStr()
      task.modified_by = actor.name
      writeVersion('Task', task.name, changed, actor.name)
    }
    // on_update: reschedule_dependent_tasks → update_project → update_previous_project
    rescheduleDependents(task, actor, seen)
    updateProject(task.project)
    if (before.project !== task.project) updateProject(before.project)
    return task
  }

  function removeTask(name: string): void {
    const task = findTask(name)
    if (db.tasks.some((t) => t.parent_task === name)) {
      throw validationError('Child Task exists for this Task. You can not delete this Task.')
    }
    db.tasks = db.tasks.filter((t) => t.name !== name)
    for (const t of db.tasks) t.dependsOn = t.dependsOn.filter((d) => d !== name)
    db.todos = db.todos.filter((t) => t.reference_name !== name)
    db.comments = db.comments.filter((c) => c.reference_name !== name)
    db.versions = db.versions.filter((v) => !(v.ref_doctype === 'Task' && v.docname === name))
    db.files = db.files.filter((f) => f.attached_to !== name)
    db.follows = db.follows.filter((f) => f.task !== name)
    db.timeEntries = db.timeEntries.filter((e) => e.task !== name)
    updateProject(task.project)
  }

  function listTasks(q: TaskQuery): Task[] {
    let out = db.tasks.filter((t) => !t.is_template)
    if (q.project) out = out.filter((t) => t.project === q.project)
    if (q.projects && q.projects.length > 0) out = out.filter((t) => t.project !== null && q.projects!.includes(t.project))
    if (q.assignee) out = out.filter((t) => t.assignees.includes(q.assignee!))
    if (q.parent) out = out.filter((t) => t.parent_task === q.parent)
    if (q.status && q.status.length > 0) out = out.filter((t) => q.status!.includes(t.status))
    else if (!q.includeClosed) out = out.filter((t) => !isClosedStatus(t.status))
    if (q.modifiedSince) out = out.filter((t) => t.modified > q.modifiedSince!)
    if (q.search) {
      const s = q.search.toLowerCase()
      out = out.filter((t) => t.subject.toLowerCase().includes(s) || t.name.toLowerCase().includes(s))
    }
    out = [...out].sort((a, b) => (a.creation < b.creation ? 1 : a.creation > b.creation ? -1 : 0))
    if (q.limit && q.limit > 0) out = out.slice(0, q.limit)
    return out.map((t) => clone(t))
  }

  function docPermissions(): DocPermissions {
    const canEdit = currentUser ? toSessionUser(currentUser).canEdit : false
    return {
      read: true,
      write: canEdit,
      create: canEdit,
      delete: canEdit,
      submit: false,
      cancel: false,
      amend: false,
      print: true,
      email: true,
      report: true,
      import: false,
      export: true,
      share: canEdit,
    }
  }

  function taskVersions(name: string): VersionEntry[] {
    return db.versions
      .filter((v) => v.ref_doctype === 'Task' && v.docname === name)
      .sort((a, b) => (a.creation < b.creation ? -1 : 1))
      .map((v) => ({ name: v.name, owner: v.owner, creation: v.creation, docname: v.docname, changed: clone(v.changed) }))
  }

  function taskComments(name: string): Comment[] {
    return db.comments
      .filter((c) => c.reference_name === name && c.comment_type === 'Comment')
      .sort((a, b) => (a.creation < b.creation ? -1 : 1))
      .map((c) => clone(c))
  }

  function taskAssignments(name: string): Assignment[] {
    return db.todos
      .filter((t) => t.reference_name === name)
      .sort((a, b) => (a.creation < b.creation ? -1 : 1))
      .map((t) => ({ name: t.name, user: t.allocated_to, status: t.status, assigned_by: t.assigned_by, date: t.date, creation: t.creation }))
  }

  function taskAttachments(name: string): Attachment[] {
    return db.files
      .filter((f) => f.attached_to === name)
      .map((f) => ({ name: f.name, file_name: f.file_name, file_url: f.file_url, is_private: f.is_private, file_size: f.file_size, creation: f.creation, owner: f.owner }))
  }

  function listTime(q: TimeQuery): TimeEntry[] {
    return db.timeEntries
      .filter(
        (e) =>
          (!q.task || e.task === q.task) &&
          (!q.project || e.project === q.project) &&
          (!q.user || e.user === q.user) &&
          (!q.from || e.date >= q.from) &&
          (!q.to || e.date <= q.to),
      )
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .map((e) => clone(e))
  }

  flipOverdue()

  // -------------------------------------------------------------------------
  // Adapter
  // -------------------------------------------------------------------------

  const auth: MockAuthAdapter = {
    async login(email, password) {
      await wait()
      const u = userById(email)
      if (!u || !u.enabled || password !== DEMO_PASSWORD) {
        throw new AdapterError('Invalid login credentials', { status: 401, code: 'AuthenticationError' })
      }
      currentUser = u
      saveSession(storage, u.name)
      return toSessionUser(u)
    },
    async loginAs(email) {
      await wait()
      const u = userById(email)
      if (!u || !u.enabled) throw new AdapterError('Invalid login credentials', { status: 401, code: 'AuthenticationError' })
      currentUser = u
      saveSession(storage, u.name)
      return toSessionUser(u)
    },
    async logout() {
      await wait()
      currentUser = null
      saveSession(storage, null)
    },
    async restore() {
      await wait()
      const email = loadSession(storage)
      if (!email) return null
      const u = userById(email)
      if (!u || !u.enabled) return null
      currentUser = u
      return toSessionUser(u)
    },
    demoLogins() {
      return demoLogins()
    },
  }

  const adapter: MockAdapter = {
    mode: 'mock',
    auth,

    users: {
      async list() {
        await wait()
        requireUser()
        return db.users.filter((u) => u.enabled).map(toAppUser).sort((a, b) => a.full_name.localeCompare(b.full_name))
      },
      async me() {
        await wait()
        return toSessionUser(requireUser())
      },
    },

    spaces: {
      async list() {
        await wait()
        requireUser()
        return db.spaces.map<Space>((s) => ({ name: s.name, description: s.description, color: colorForString(s.name) }))
      },
      async create(name) {
        await wait()
        requireEdit()
        const clean = name.trim()
        if (!clean) throw validationError('Project Type name is mandatory')
        if (db.spaces.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
          throw new AdapterError(`Project Type ${clean} already exists`, { status: 409, code: 'DuplicateEntryError' })
        }
        db.spaces.push({ name: clean, description: null })
        persist()
        return { name: clean, description: null, color: colorForString(clean) }
      },
    },

    projects: {
      async list(q: ProjectQuery = {}) {
        await wait()
        requireUser()
        return db.projects
          .filter((p) => (!q.status || q.status.length === 0 || q.status.includes(p.status)) && (!q.type || p.project_type === q.type))
          .sort((a, b) => (a.creation < b.creation ? 1 : -1))
          .map(toProject)
      },
      async get(name) {
        await wait()
        requireUser()
        return toProject(findProject(name))
      },
      async create(input: NewProject) {
        await wait()
        const actor = requireEdit()
        const pname = input.project_name?.trim()
        if (!pname) throw new AdapterError('Project Name is mandatory', { status: 417, code: 'MandatoryError' })
        if (db.projects.some((p) => p.project_name.toLowerCase() === pname.toLowerCase())) {
          throw new AdapterError(`Project ${pname} already exists`, { status: 409, code: 'DuplicateEntryError' })
        }
        if (input.expected_start_date && input.expected_end_date && input.expected_start_date > input.expected_end_date) {
          throw validationError('Expected Start Date must be before Expected End Date')
        }
        const when = nowStr()
        const row: ProjectRow = {
          name: nextName(db, 'project', year()),
          owner: actor.name,
          creation: when,
          modified: when,
          project_name: pname,
          status: input.status ?? 'Open',
          project_type: input.project_type ?? null,
          priority: input.priority ?? 'Medium',
          percent_complete_method: input.percent_complete_method ?? 'Task Completion',
          is_active: input.is_active ?? 'Yes',
          expected_start_date: input.expected_start_date ?? null,
          expected_end_date: input.expected_end_date ?? null,
          percent_complete: input.percent_complete_method === 'Manual' ? (input.percent_complete ?? 0) : 0,
          notes: input.notes ?? null,
          company: input.company ?? DEMO_COMPANY,
          department: input.department ?? null,
          actual_start_date: null,
          actual_end_date: null,
          actual_time: 0,
          users: [],
        }
        for (const id of input.users ?? []) {
          const u = userById(id)
          if (u && !row.users.some((x) => x.user === u.name)) row.users.push({ user: u.name, full_name: u.full_name, email: u.name, image: u.user_image })
        }
        if (row.status === 'Completed') {
          // update_percent_complete: a Completed project without tasks flips to Manual at 100% (§14.4)
          row.percent_complete_method = 'Manual'
          row.percent_complete = 100
        }
        if (row.project_type && !db.spaces.some((s) => s.name === row.project_type)) db.spaces.push({ name: row.project_type, description: null })
        db.projects.push(row)
        persist()
        return toProject(row)
      },
      async update(name, patch: Partial<ProjectFields>) {
        await wait()
        const actor = requireEdit()
        const p = findProject(name)
        const before = clone(p)
        const clean = pickProjectFields(patch)
        Object.assign(p, clean)
        if (p.expected_start_date && p.expected_end_date && p.expected_start_date > p.expected_end_date) {
          Object.assign(p, before)
          throw validationError('Expected Start Date must be before Expected End Date')
        }
        const tasks = db.tasks.filter((t) => t.project === name)
        if (p.status === 'Completed' && before.status !== 'Completed') {
          if (tasks.length === 0) {
            p.percent_complete_method = 'Manual'
            p.percent_complete = 100
          } else if (p.percent_complete_method !== 'Manual') {
            updateProject(name)
            if (p.percent_complete < 100) {
              const pct = p.percent_complete
              Object.assign(p, before)
              throw validationError(`Project ${name} is only ${pct}% complete. Complete or cancel its tasks first.`)
            }
          } else {
            p.percent_complete = 100
          }
        }
        if (p.percent_complete_method === 'Manual') {
          if (p.status === 'Completed') p.percent_complete = 100
          if (p.percent_complete < 0 || p.percent_complete > 100) {
            Object.assign(p, before)
            throw validationError('% Complete must be between 0 and 100')
          }
        } else {
          updateProject(name) // derives Open/Completed unless On hold / Cancelled
        }
        if (p.project_type && !db.spaces.some((s) => s.name === p.project_type)) db.spaces.push({ name: p.project_type, description: null })
        const changed = diffFields(before, p, PROJECT_FIELD_KEYS)
        if (changed.length > 0) {
          p.modified = nowStr()
          writeVersion('Project', p.name, changed, actor.name)
        }
        persist()
        return toProject(p)
      },
      async setMembers(name, users) {
        await wait()
        requireEdit()
        const p = findProject(name)
        p.users = users
          .map((id) => userById(id))
          .filter((u): u is MockUser => !!u)
          .filter((u, i, arr) => arr.findIndex((x) => x.name === u.name) === i)
          .map((u) => ({ user: u.name, full_name: u.full_name, email: u.name, image: u.user_image }))
        p.modified = nowStr()
        persist()
        return toProject(p)
      },
      async delete(name) {
        await wait()
        requireEdit()
        findProject(name)
        const linked = db.tasks.find((t) => t.project === name)
        if (linked) {
          throw new AdapterError(`Cannot delete or cancel because Project ${name} is linked with Task ${linked.name}`, {
            status: 417,
            code: 'LinkExistsError',
            ref: linked.name,
          })
        }
        db.projects = db.projects.filter((p) => p.name !== name)
        db.events = db.events.filter((e) => e.project !== name)
        db.admin.userPerms = db.admin.userPerms.filter((up) => !(up.allow === 'Project' && up.for_value === name))
        persist()
      },
    },

    tasks: {
      async list(q: TaskQuery = {}) {
        await wait()
        requireUser()
        flipOverdue()
        return listTasks(q)
      },
      async get(name): Promise<TaskDetail> {
        await wait()
        const me = requireUser()
        const task = findTask(name)
        return {
          task: clone(task),
          comments: taskComments(name),
          versions: taskVersions(name),
          assignments: taskAssignments(name),
          attachments: taskAttachments(name),
          permissions: docPermissions(),
          tags: [...task.tags],
          timeEntries: listTime({ task: name }),
          subtasks: db.tasks.filter((t) => t.parent_task === name).map((t) => clone(t)),
          isFollowed: db.follows.some((f) => f.user === me.name && f.task === name),
        }
      },
      async create(input: NewTask) {
        await wait()
        const actor = requireEdit()
        const subject = input.subject?.trim()
        if (!subject) throw new AdapterError('Subject is mandatory', { status: 417, code: 'MandatoryError' })
        const parent = input.parent_task ? findTask(input.parent_task) : null
        if (parent?.status === 'Completed' && !(input.status && isClosedStatus(input.status))) {
          throw validationError(`Cannot add an open task under the completed task ${parent.name}`)
        }
        const project = input.project ?? parent?.project ?? null
        const projectRow = project ? findProject(project) : null
        const when = nowStr()
        const today = todayStr()
        let status: TaskStatus = input.status ?? DEFAULT_STATUS
        if (status === 'Overdue') {
          const due = dateOnly(input.exp_end_date)
          if (!due || !(due < today)) status = 'Open'
        }
        const task: Task = {
          name: nextName(db, 'task', year()),
          owner: actor.name,
          creation: when,
          modified: when,
          modified_by: actor.name,
          subject,
          project,
          status,
          priority: input.priority ?? DEFAULT_PRIORITY,
          description: input.description ?? null,
          parent_task: parent?.name ?? null,
          is_group: input.is_group ?? false,
          is_milestone: input.is_milestone ?? false,
          exp_start_date: input.exp_start_date ?? null,
          exp_end_date: input.exp_end_date ?? (parent?.exp_end_date ?? null),
          expected_time: input.expected_time ?? 0,
          progress: status === 'Completed' ? 100 : (input.progress ?? 0),
          // §14.2: v16 fills completed_on; completed_by is never filled by the server, so the app sends it
          completed_on: status === 'Completed' ? (input.completed_on ?? today) : null,
          completed_by: status === 'Completed' ? (input.completed_by ?? actor.name) : null,
          review_date: input.review_date ?? null,
          closing_date: input.closing_date ?? null,
          // §14.1: timesheet-derived, never written by the app
          act_start_date: null,
          act_end_date: null,
          type: input.type ?? null,
          color: input.color ?? null,
          task_weight: input.task_weight ?? 0,
          // §6: subtasks inherit project and company
          company: input.company ?? parent?.company ?? projectRow?.company ?? DEMO_COMPANY,
          department: input.department ?? null,
          actual_time: 0,
          is_template: false,
          assignees: [],
          tags: [],
          dependsOn: [],
        }
        if (task.exp_start_date && task.exp_end_date && task.exp_start_date > task.exp_end_date) {
          throw validationError('Expected Start Date must be before Expected End Date')
        }
        if (task.progress < 0 || task.progress > 100) throw validationError('Progress % for a task must be between 0 and 100.')
        const deps = [...new Set((input.dependsOn ?? []).filter((d) => d !== task.name))]
        for (const d of deps) findTask(d) // validate before anything is written
        if (deps.length > 0) {
          checkCircular(task.name, deps)
          if (parent) checkCircular(parent.name, deps) // the parent will depend on this task
        }
        if (parent && !parent.is_group) {
          // §14.5: the parent must be a group before the child is inserted
          const pBefore = clone(parent)
          parent.is_group = true
          parent.modified = when
          parent.modified_by = actor.name
          writeVersion('Task', parent.name, diffFields(pBefore, parent, ['is_group']), actor.name)
        }
        db.tasks.push(task)
        if (parent) addToParentDependsOn(parent, task.name, actor)
        if (deps.length > 0) task.dependsOn = deps
        for (const tag of input.tags ?? []) {
          const t = tag.trim()
          if (t && !task.tags.includes(t)) task.tags.push(t)
          if (t && !db.tags.includes(t)) db.tags.push(t)
        }
        if (input.assignees && input.assignees.length > 0 && !isClosedStatus(task.status)) assignUsers(task, input.assignees, actor)
        updateProject(task.project)
        persist()
        return clone(task)
      },
      async update(name, patch, opts) {
        await wait()
        const actor = requireEdit()
        const task = saveTask(name, patch, actor)
        if (opts?.comment) insertComment(task, opts.comment, actor)
        persist()
        return clone(task)
      },
      async bulkUpdate(names, patch) {
        await wait()
        const actor = requireEdit()
        const out: Task[] = []
        for (const n of names) out.push(clone(saveTask(n, patch, actor)))
        persist()
        return out
      },
      async setStatus(name, status) {
        await wait()
        const actor = requireEdit()
        // snapshot: saveTask mutates the live row, so decisions must use the state before the save
        const before = clone(findTask(name))
        const today = todayStr()
        const patch: Partial<TaskFields> = { status }
        const previousAssignees = [...before.assignees]
        const completing = status === 'Completed' && before.status !== 'Completed'
        const reopening = before.status === 'Completed' && !isClosedStatus(status)
        // §14.1: Working / Completed never write act_start_date / act_end_date (timesheet-derived)
        switch (status) {
          case 'Pending Review':
            if (!before.review_date) patch.review_date = today
            break
          case 'Completed':
            if (completing) {
              // §14.2: send progress 100 + completed_on, and completed_by (the server never fills it)
              patch.progress = 100
              patch.completed_on = today
              patch.completed_by = previousAssignees[0] ?? actor.name
            }
            break
          default:
            break
        }
        if (reopening) {
          // §6: clear the completion data but keep the progress (ERPNext would reset it to 0)
          patch.completed_on = null
          patch.completed_by = null
          patch.progress = before.progress
        }
        const saved = saveTask(name, patch, actor)
        if (completing) {
          // §14.7: the comment is the readable record of who did it once `_assign` is emptied
          const due = dateOnly(before.exp_end_date)
          const late = due ? Math.max(0, diffDays(today, due)) : null
          const people = (previousAssignees.length > 0 ? previousAssignees : [actor.name]).map((id) => ({ name: id, full_name: fullName(id) }))
          insertComment(saved, completionComment(people, today, late), actor)
        }
        persist()
        return clone(saved)
      },
      async setDue(name, due, reason) {
        await wait()
        const actor = requireEdit()
        const task = findTask(name)
        const old = task.exp_end_date
        const saved = saveTask(name, { exp_end_date: due }, actor)
        if (old && old !== (due ?? null)) {
          insertComment(saved, dueMovedComment(old, due, { name: actor.name, full_name: actor.full_name }, reason), actor)
        }
        persist()
        return clone(saved)
      },
      // §14.22: assign_to.add / remove check only READ permission on the task, so on the real
      // site a member can assign through the raw API. The UI hides it (and the query hooks guard
      // on canEdit); the demo reproduces the server rule rather than a stricter one.
      async assign(name, users) {
        await wait()
        const actor = requireUser()
        const task = findTask(name)
        if (isClosedStatus(task.status)) throw validationError(`Cannot assign a ${task.status} task`)
        assignUsers(task, users, actor)
        persist()
        return clone(task)
      },
      async unassign(name, user) {
        await wait()
        const actor = requireUser()
        const task = findTask(name)
        const u = userById(user)
        const when = nowStr()
        for (const t of db.todos) {
          if (t.reference_name === name && t.allocated_to === (u?.name ?? user) && t.status === 'Open') {
            t.status = 'Cancelled'
            t.modified = when
          }
        }
        recomputeAssign(task)
        if (u) {
          addNotification(
            u.name,
            actor.name,
            'Assignment',
            task.name,
            `Your assignment on <b>Task</b> <b class="subject-title">${task.subject}</b> has been removed by <b>${actor.full_name}</b>`,
          )
        }
        persist()
        return clone(task)
      },
      async setDependencies(name, dependsOn) {
        await wait()
        const actor = requireEdit()
        const task = findTask(name)
        const deps = [...new Set(dependsOn.filter((d) => d !== name))]
        for (const d of deps) findTask(d)
        checkCircular(name, deps)
        const before = [...task.dependsOn]
        task.dependsOn = deps // §14.11: the array REPLACES the child table
        // child-table changes are Version `added` / `removed` rows (as the ERPNext adapter normalises them)
        const changed: VersionChange[] = [
          ...deps.filter((d) => !before.includes(d)).map<VersionChange>((d) => ['depends_on', null, d]),
          ...before.filter((d) => !deps.includes(d)).map<VersionChange>((d) => ['depends_on', d, null]),
        ]
        if (changed.length > 0) {
          task.modified = nowStr()
          task.modified_by = actor.name
          writeVersion('Task', name, changed, actor.name)
        }
        // a set_value is a full save: on_update reschedules dependants and updates the project
        rescheduleDependents(task, actor, new Set())
        updateProject(task.project)
        persist()
        return clone(task)
      },
      async delete(name) {
        await wait()
        requireEdit()
        removeTask(name)
        persist()
      },
      async versions(name) {
        await wait()
        requireUser()
        findTask(name)
        return taskVersions(name)
      },
      async versionsFor(names) {
        await wait()
        requireUser()
        const out: Record<string, VersionEntry[]> = {}
        for (const n of names) out[n] = taskVersions(n)
        return out
      },
      async assignmentHistory(names) {
        await wait()
        requireUser()
        const out: Record<string, string[]> = {}
        for (const n of names) {
          out[n] = [...new Set(db.todos.filter((t) => t.reference_name === n).map((t) => t.allocated_to))]
        }
        return out
      },
    },

    comments: {
      async list(task) {
        await wait()
        requireUser()
        findTask(task)
        return taskComments(task)
      },
      async add(task, html) {
        await wait()
        const me = requireUser()
        const t = findTask(task)
        if (!html || !html.trim()) throw validationError('Comment cannot be empty')
        const c = insertComment(t, html, me)
        persist()
        return clone(c)
      },
      async update(id, html) {
        await wait()
        const me = requireUser()
        const c = db.comments.find((x) => x.name === id)
        if (!c) throw notFound('Comment', id)
        if (c.comment_email !== me.name && !toSessionUser(me).isAdmin) throw permissionError('Comment can only be edited by the owner')
        c.content = sanitizeHtml(html)
        c.modified = nowStr()
        persist()
        return clone(c)
      },
      async remove(id) {
        await wait()
        const me = requireUser()
        const c = db.comments.find((x) => x.name === id)
        if (!c) throw notFound('Comment', id)
        // §14.20: deleting needs the Comment delete right — members cannot delete even their own
        // comments; only managers and System Managers get Delete (any comment, as in the UI).
        const session = toSessionUser(me)
        if (!session.canEdit && !session.isAdmin) throw permissionError('Not permitted: only managers can delete comments')
        db.comments = db.comments.filter((x) => x.name !== id)
        persist()
      },
    },

    tags: {
      async list() {
        await wait()
        requireUser()
        return [...db.tags].sort((a, b) => a.localeCompare(b))
      },
      async add(task, tag) {
        await wait()
        requireEdit()
        const t = findTask(task)
        const clean = tag.trim()
        if (!clean) return
        if (!t.tags.includes(clean)) t.tags.push(clean)
        if (!db.tags.includes(clean)) db.tags.push(clean)
        persist()
      },
      async remove(task, tag) {
        await wait()
        requireEdit()
        const t = findTask(task)
        t.tags = t.tags.filter((x) => x.toLowerCase() !== tag.trim().toLowerCase())
        persist()
      },
    },

    files: {
      async upload(task, file) {
        await wait()
        const me = requireEdit()
        findTask(task)
        const row = {
          name: nextName(db, 'file', year()),
          file_name: file.name,
          file_url: `/private/files/${encodeURIComponent(file.name)}`,
          is_private: true,
          file_size: file.size,
          creation: nowStr(),
          owner: me.name,
          attached_to: task,
        }
        db.files.push(row)
        persist()
        const { attached_to: _ignored, ...attachment } = row
        return attachment
      },
      async remove(fileName) {
        await wait()
        requireEdit()
        db.files = db.files.filter((f) => f.name !== fileName)
        persist()
      },
    },

    time: {
      async list(q) {
        await wait()
        requireUser()
        return listTime(q)
      },
      async add(e: NewTimeEntry) {
        await wait()
        const me = requireUser()
        const user = e.user ? (userById(e.user)?.name ?? e.user) : me.name
        if (user !== me.name && !toSessionUser(me).canEdit) throw permissionError('Not permitted: you can only log your own time')
        const task = findTask(e.task)
        if (!(e.hours > 0)) throw validationError('Hours must be greater than zero')
        const date = e.date ?? todayStr()
        const existing = db.timeEntries.find((x) => x.user === user && x.date === date && (x.docstatus ?? 0) === 0)
        const name = existing?.name ?? nextName(db, 'timesheet', year())
        const fromTime = e.from_time ?? `${date} 09:00:00`
        const row: TimeEntry = {
          name,
          row: nextName(db, 'row', year()),
          task: task.name,
          project: e.project ?? task.project,
          hours: Math.round(e.hours * 100) / 100,
          from_time: fromTime,
          to_time: e.to_time ?? toDateTimeString(new Date(Date.parse(fromTime.replace(' ', 'T')) + e.hours * 3600 * 1000)),
          description: e.description ?? null,
          user,
          employee: userById(user)?.employee ?? null,
          date,
          activity_type: e.activity_type ?? null,
          docstatus: 0,
        }
        db.timeEntries.push(row)
        persist()
        return clone(row)
      },
      async remove(id) {
        await wait()
        const me = requireUser()
        const row = db.timeEntries.find((x) => x.row === id)
        if (!row) throw notFound('Timesheet Detail', id)
        if (row.user !== me.name && !toSessionUser(me).canEdit) throw permissionError()
        if (row.docstatus === 1 || row.docstatus === 2) throw validationError(`Timesheet ${row.name} is submitted; its rows cannot be removed`)
        db.timeEntries = db.timeEntries.filter((x) => x.row !== id)
        persist()
      },
    },

    notifications: {
      async list() {
        await wait()
        const me = requireUser()
        return db.notifications
          .filter((n) => n.for_user === me.name)
          .sort((a, b) => (a.creation < b.creation ? 1 : -1))
          .map<AppNotification>((n) => ({
            name: n.name,
            subject: n.subject,
            type: n.type,
            document_type: n.document_type,
            document_name: n.document_name,
            from_user: n.from_user,
            read: n.read,
            creation: n.creation,
          }))
      },
      async markRead(id) {
        await wait()
        const me = requireUser()
        const n = db.notifications.find((x) => x.name === id && x.for_user === me.name)
        if (n) n.read = true
        persist()
      },
      async markAllRead() {
        await wait()
        const me = requireUser()
        for (const n of db.notifications) if (n.for_user === me.name) n.read = true
        persist()
      },
    },

    meetings: {
      async list(q: MeetingQuery) {
        await wait()
        requireUser()
        const from = q.from.length === 10 ? `${q.from} 00:00:00` : q.from
        const to = q.to.length === 10 ? `${q.to} 23:59:59` : q.to
        return db.events
          .filter((e) => e.event_category === 'Meeting' && e.starts_on >= from && e.starts_on <= to && (!q.project || e.project === q.project))
          .sort((a, b) => (a.starts_on < b.starts_on ? -1 : 1))
          .map(toMeeting)
      },
      async get(id) {
        await wait()
        requireUser()
        const e = db.events.find((x) => x.name === id)
        if (!e) throw notFound('Event', id)
        return toMeeting(e)
      },
      async create(m: NewMeeting) {
        await wait()
        const actor = requireEdit()
        if (!m.subject?.trim()) throw new AdapterError('Subject is mandatory', { status: 417, code: 'MandatoryError' })
        if (!m.starts_on) throw new AdapterError('Starts on is mandatory', { status: 417, code: 'MandatoryError' })
        if (m.project) findProject(m.project)
        const participants = m.participants ?? (m.project ? [actor.name, ...findProject(m.project).users.map((u) => u.user)] : db.users.map((u) => u.name))
        const ev: EventRow = {
          name: nextName(db, 'event', year()),
          subject: m.subject.trim(),
          starts_on: m.starts_on,
          ends_on: m.ends_on ?? null,
          status: 'Open',
          description: m.description ?? null,
          project: m.project ?? null,
          participants: [...new Set(participants)],
          owner: actor.name,
          creation: nowStr(),
          event_category: 'Meeting',
          event_type: 'Public',
          send_reminder: false,
        }
        db.events.push(ev)
        persist()
        return toMeeting(ev)
      },
      async update(id, patch) {
        await wait()
        requireEdit()
        const e = db.events.find((x) => x.name === id)
        if (!e) throw notFound('Event', id)
        if (patch.subject !== undefined) e.subject = patch.subject
        if (patch.starts_on !== undefined) e.starts_on = patch.starts_on
        if (patch.ends_on !== undefined) e.ends_on = patch.ends_on
        if (patch.status !== undefined) e.status = patch.status
        if (patch.description !== undefined) e.description = patch.description
        if (patch.project !== undefined) e.project = patch.project
        if (patch.participants !== undefined) e.participants = [...new Set(patch.participants)]
        persist()
        return toMeeting(e)
      },
    },

    follow: {
      async is(task) {
        await wait()
        const me = requireUser()
        return db.follows.some((f) => f.user === me.name && f.task === task)
      },
      async set(task, on) {
        await wait()
        const me = requireUser()
        findTask(task)
        db.follows = db.follows.filter((f) => !(f.user === me.name && f.task === task))
        if (on) db.follows.push({ user: me.name, task })
        persist()
      },
    },

    settings: {
      async get<T>(key: string): Promise<T | null> {
        await wait()
        const me = requireUser()
        const v = db.settings[me.name]?.[key]
        return v === undefined ? null : (clone(v) as T)
      },
      async set<T>(key: string, value: T): Promise<void> {
        await wait()
        const me = requireUser()
        const bucket = (db.settings[me.name] ??= {})
        bucket[key] = clone(value)
        persist()
      },
    },

    admin: {
      async diagnostics(): Promise<Diagnostics> {
        await wait()
        const me = requireUser()
        const session = toSessionUser(me)
        const overdue = db.tasks.filter((t) => t.status === 'Overdue').length
        const warnings: string[] = []
        if (!db.admin.taskTrackChanges) warnings.push('Task change tracking is off: deadline history relies on comments only.')
        if (!db.admin.perms.some((p) => p.doctype === 'Task' && p.role === 'Projects Manager')) warnings.push('No "Projects Manager" permission row on Task.')
        if (db.admin.perms.some((p) => p.doctype === 'Task' && p.role === 'Projects User' && p.write)) warnings.push('Projects User can still write Tasks (members are not view-only on the server).')
        if (!me.employee) warnings.push(`${me.full_name} has no Employee record linked; timesheets fall back to manual hours.`)
        return {
          versions: { frappe: '16.31.0 (demo)', erpnext: '16.32.3 (demo)', 'manna-projects': 'demo' },
          user: me.name,
          roles: session.roles,
          taskTrackChanges: db.admin.taskTrackChanges,
          projectTrackChanges: db.admin.projectTrackChanges,
          overdueScheduler: { overdueCount: overdue, lastFlip: db.lastOverdueFlip, healthy: true },
          counts: {
            projects: db.projects.length,
            tasks: db.tasks.length,
            users: db.users.filter((u) => u.enabled).length,
            timesheets: new Set(db.timeEntries.map((e) => e.name)).size,
            events: db.events.length,
            versions: db.versions.length,
          },
          employee: me.employee,
          timezone: 'Asia/Kolkata',
          checkedAt: nowStr(),
          warnings,
        }
      },
      async permissions(doctype) {
        await wait()
        requireUser()
        return db.admin.perms.filter((p) => p.doctype === doctype).map((p) => ({ ...p }))
      },
      async applyPermissionPlan(plan: PermissionPlan): Promise<ApplyResult> {
        await wait()
        requireAdmin()
        const result: ApplyResult = { applied: [], failed: [] }
        for (const step of plan.steps) {
          try {
            const idx = db.admin.perms.findIndex((p) => p.doctype === step.doctype && p.role === step.role && p.permlevel === step.permlevel)
            if (step.action === 'remove') {
              if (idx === -1) throw new Error('row not found')
              db.admin.perms.splice(idx, 1)
            } else if (idx === -1) {
              const row: PermRow = {
                doctype: step.doctype,
                role: step.role,
                permlevel: step.permlevel,
                read: true,
                write: false,
                create: false,
                delete: false,
                submit: false,
                cancel: false,
                amend: false,
                report: false,
                export: false,
                import: false,
                share: false,
                print: false,
                email: false,
                if_owner: false,
                custom: true,
                ...step.changes,
              }
              db.admin.perms.push(row)
            } else {
              Object.assign(db.admin.perms[idx]!, step.changes, { custom: true })
            }
            result.applied.push(step.id)
          } catch (e) {
            result.failed.push({ id: step.id, error: e instanceof Error ? e.message : String(e) })
          }
        }
        persist()
        return result
      },
      async ensureTrackChanges() {
        await wait()
        requireAdmin()
        db.admin.taskTrackChanges = true
        db.admin.projectTrackChanges = true
        persist()
      },
      async userPermissions(user) {
        await wait()
        requireAdmin()
        return db.admin.userPerms.filter((up) => up.allow === 'Project' && (!user || up.user === user)).map((up) => ({ ...up }))
      },
      async setUserPermission(user, project, on) {
        await wait()
        requireAdmin()
        const u = userById(user)
        if (!u) throw notFound('User', user)
        findProject(project)
        db.admin.userPerms = db.admin.userPerms.filter((up) => !(up.allow === 'Project' && up.user === u.name && up.for_value === project))
        if (on) {
          db.admin.userPerms.push({ name: nextName(db, 'userperm', year()), user: u.name, allow: 'Project', for_value: project, apply_to_all_doctypes: true, is_default: false })
        }
        persist()
      },
    },

    async search(text) {
      await wait()
      requireUser()
      const q = text.trim().toLowerCase()
      if (!q) return []
      const hits: SearchHit[] = []
      const projectName = (name: string | null) => db.projects.find((p) => p.name === name)?.project_name ?? ''
      for (const t of db.tasks) {
        if (t.subject.toLowerCase().includes(q) || t.name.toLowerCase().includes(q)) {
          hits.push({ kind: 'task', name: t.name, title: t.subject, subtitle: `${projectName(t.project)} · ${t.status}`, route: `/task/${t.name}` })
        }
        if (hits.length >= 12) break
      }
      for (const p of db.projects) {
        if (p.project_name.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) {
          hits.push({ kind: 'project', name: p.name, title: p.project_name, subtitle: p.project_type ?? 'General', route: `/project/${p.name}` })
        }
      }
      for (const s of db.spaces) {
        if (s.name.toLowerCase().includes(q)) hits.push({ kind: 'space', name: s.name, title: s.name, subtitle: 'Space', route: `/space/${encodeURIComponent(s.name)}` })
      }
      for (const u of db.users) {
        if (u.enabled && (u.full_name.toLowerCase().includes(q) || u.name.toLowerCase().includes(q))) {
          hits.push({ kind: 'user', name: u.name, title: u.full_name, subtitle: u.title })
        }
      }
      return hits.slice(0, 25)
    },

    async reset() {
      await wait()
      clearDb(storage)
      db = seed(todayStr())
      flipOverdue(true)
      persist()
    },

    db() {
      return db
    },

    today() {
      return todayStr()
    },
  }

  return adapter
}

/** Re-exported for the login page copy ("Explore the demo as …"). */
export { demoLogins } from './seed'
/** Day helpers used by devtools to nudge the demo clock. */
export const demoClock = { addDays }
