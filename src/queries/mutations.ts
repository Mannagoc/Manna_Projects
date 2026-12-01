/**
 * Optimistic mutations (ARCHITECTURE §9). Every task mutation patches every
 * cached task list containing the task AND the task detail
 * (`setQueriesData` over `keys.tasks.all`), rolls back on error with
 * `toast.error`, and invalidates after settle. Hooks guard on `canEdit`.
 */
import { useMutation, useQueryClient, type QueryClient, type QueryKey, type UseMutationResult } from '@tanstack/react-query'
import { toast } from 'sonner'
import type {
  AppNotification,
  ApplyResult,
  Attachment,
  Comment,
  Meeting,
  NewMeeting,
  NewProject,
  NewTask,
  NewTimeEntry,
  PermissionPlan,
  Project,
  ProjectFields,
  Space,
  Task,
  TaskDetail,
  TaskFields,
  TaskQuery,
  TaskStatus,
  TimeEntry,
} from '@/domain/types'
import { DEFAULT_PRIORITY, DEFAULT_STATUS, isClosedStatus } from '@/domain/constants'
import { nowDateTime, today } from '@/domain/dates'
import { AdapterError, errorMessage, getAdapter } from '@/api'
import { canEditNow, currentUserId, useSession } from '@/store/session'
import { keys } from './keys'

// ---------------------------------------------------------------------------
// Cache helpers (exported for views that need custom optimistic behaviour)
// ---------------------------------------------------------------------------

export function isTaskList(data: unknown): data is Task[] {
  return Array.isArray(data) && (data.length === 0 || (typeof data[0] === 'object' && data[0] !== null && 'subject' in data[0] && 'assignees' in data[0]))
}

export function isTaskDetail(data: unknown): data is TaskDetail {
  return typeof data === 'object' && data !== null && 'task' in data && 'comments' in data && 'versions' in data
}

/** Apply `updater` to the task wherever it is cached (lists, detail, subtasks). */
export function patchTaskInCache(qc: QueryClient, name: string, updater: (task: Task) => Task): void {
  qc.setQueriesData<unknown>({ queryKey: keys.tasks.all }, (data: unknown) => {
    if (isTaskList(data)) {
      let changed = false
      const next = data.map((t) => {
        if (t.name !== name) return t
        changed = true
        return updater(t)
      })
      return changed ? next : data
    }
    if (isTaskDetail(data)) {
      let next = data
      if (data.task.name === name) next = { ...next, task: updater(data.task) }
      if (data.subtasks.some((s) => s.name === name)) next = { ...next, subtasks: data.subtasks.map((s) => (s.name === name ? updater(s) : s)) }
      return next
    }
    return data
  })
}

export function removeTaskFromCache(qc: QueryClient, name: string): void {
  qc.setQueriesData<unknown>({ queryKey: keys.tasks.all }, (data: unknown) => {
    if (isTaskList(data)) return data.some((t) => t.name === name) ? data.filter((t) => t.name !== name) : data
    if (isTaskDetail(data) && data.subtasks.some((s) => s.name === name)) return { ...data, subtasks: data.subtasks.filter((s) => s.name !== name) }
    return data
  })
  qc.removeQueries({ queryKey: keys.tasks.detail(name) })
}

function listQueryMatches(q: TaskQuery, task: Task): boolean {
  if (q.project && q.project !== task.project) return false
  if (q.projects && q.projects.length > 0 && (!task.project || !q.projects.includes(task.project))) return false
  if (q.assignee && !task.assignees.includes(q.assignee)) return false
  if (q.parent && q.parent !== task.parent_task) return false
  if (q.status && q.status.length > 0 && !q.status.includes(task.status)) return false
  if (!q.status && !q.includeClosed && isClosedStatus(task.status)) return false
  return true
}

/** Insert a task into every cached list whose query would include it (newest first). */
export function insertTaskInCache(qc: QueryClient, task: Task): void {
  // setQueriesData's updater gets only the data, not the query, so iterate the
  // cached lists to read each one's TaskQuery from its key (['tasks','list',q]).
  for (const [queryKey, data] of qc.getQueriesData<unknown>({ queryKey: keys.tasks.lists() })) {
    if (!isTaskList(data)) continue
    const q = (queryKey[2] ?? {}) as TaskQuery
    if (!listQueryMatches(q, task)) continue
    if (data.some((t) => t.name === task.name)) continue
    qc.setQueryData(queryKey, [task, ...data])
  }
  if (task.parent_task) {
    qc.setQueryData<TaskDetail | undefined>(keys.tasks.detail(task.parent_task), (detail) =>
      detail && !detail.subtasks.some((s) => s.name === task.name) ? { ...detail, subtasks: [...detail.subtasks, task] } : detail,
    )
  }
}

export function patchProjectInCache(qc: QueryClient, name: string, updater: (p: Project) => Project): void {
  qc.setQueriesData<unknown>({ queryKey: keys.projects.all }, (data: unknown) => {
    if (Array.isArray(data)) {
      const list = data as Project[]
      return list.some((p) => p.name === name) ? list.map((p) => (p.name === name ? updater(p) : p)) : data
    }
    if (typeof data === 'object' && data !== null && 'project_name' in data && (data as Project).name === name) return updater(data as Project)
    return data
  })
}

type Snapshot = Array<[QueryKey, unknown]>

function snapshot(qc: QueryClient, prefixes: QueryKey[]): Snapshot {
  const out: Snapshot = []
  for (const key of prefixes) for (const entry of qc.getQueriesData<unknown>({ queryKey: key })) out.push(entry)
  return out
}

function restore(qc: QueryClient, snap: Snapshot): void {
  for (const [key, data] of snap) qc.setQueryData(key, data)
}

function viewOnlyError(): AdapterError {
  return new AdapterError('View only — changes are made by the Project Manager in the daily meeting', { status: 403, code: 'PermissionError' })
}

// ---------------------------------------------------------------------------
// Generic optimistic mutation
// ---------------------------------------------------------------------------

export interface OptimisticConfig<TVars, TResult> {
  mutationFn: (vars: TVars) => Promise<TResult>
  /** Key prefixes to cancel + snapshot before, and invalidate after. */
  keys: (vars: TVars) => QueryKey[]
  /** Apply the optimistic change. */
  apply?: (qc: QueryClient, vars: TVars) => void
  /** Apply the server result on success. */
  commit?: (qc: QueryClient, result: TResult, vars: TVars) => void
  /** Extra keys to invalidate after settle. */
  invalidate?: (vars: TVars, result: TResult | undefined) => QueryKey[]
  /** Guard on `canEdit` (default true). */
  requireEdit?: boolean
  onSuccess?: (result: TResult, vars: TVars) => void
}

export interface OptimisticContext {
  snapshot: Snapshot
}

export function useOptimistic<TVars, TResult>(cfg: OptimisticConfig<TVars, TResult>): UseMutationResult<TResult, Error, TVars, OptimisticContext> {
  const qc = useQueryClient()
  return useMutation<TResult, Error, TVars, OptimisticContext>({
    mutationFn: (vars) => {
      if (cfg.requireEdit !== false && !canEditNow()) return Promise.reject(viewOnlyError())
      return cfg.mutationFn(vars)
    },
    onMutate: async (vars) => {
      const prefixes = cfg.keys(vars)
      await Promise.all(prefixes.map((key) => qc.cancelQueries({ queryKey: key })))
      const snap = snapshot(qc, prefixes)
      if (cfg.requireEdit === false || canEditNow()) cfg.apply?.(qc, vars)
      return { snapshot: snap }
    },
    onError: (error, _vars, ctx) => {
      if (ctx) restore(qc, ctx.snapshot)
      toast.error(errorMessage(error))
    },
    onSuccess: (result, vars) => {
      cfg.commit?.(qc, result, vars)
      cfg.onSuccess?.(result, vars)
    },
    onSettled: (result, _error, vars) => {
      for (const key of cfg.keys(vars)) void qc.invalidateQueries({ queryKey: key })
      for (const key of cfg.invalidate?.(vars, result ?? undefined) ?? []) void qc.invalidateQueries({ queryKey: key })
    },
  })
}

function stamp(task: Task, patch: Partial<Task>): Task {
  return { ...task, ...patch, modified: nowDateTime(), modified_by: currentUserId() ?? task.modified_by }
}

const taskKeys = () => [keys.tasks.all]
const taskAndProjectKeys = () => [keys.tasks.all, keys.projects.all]

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export interface UpdateTaskVars {
  name: string
  patch: Partial<TaskFields>
  comment?: string
}

export function useUpdateTask() {
  return useOptimistic<UpdateTaskVars, Task>({
    mutationFn: ({ name, patch, comment }) => getAdapter().tasks.update(name, patch, comment ? { comment } : undefined),
    keys: taskAndProjectKeys,
    apply: (qc, { name, patch }) => patchTaskInCache(qc, name, (t) => stamp(t, patch)),
    commit: (qc, task) => patchTaskInCache(qc, task.name, () => task),
    invalidate: ({ name, comment }) => (comment ? [keys.comments.list(name)] : []),
  })
}

export function useCreateTask() {
  return useOptimistic<NewTask, Task>({
    mutationFn: (input) => getAdapter().tasks.create(input),
    keys: taskAndProjectKeys,
    apply: (qc, input) => {
      const now = nowDateTime()
      const status = input.status ?? DEFAULT_STATUS
      const temp: Task = {
        name: `tmp-${Date.now().toString(36)}`,
        owner: currentUserId() ?? '',
        creation: now,
        modified: now,
        modified_by: currentUserId() ?? '',
        subject: input.subject,
        project: input.project ?? null,
        status,
        priority: input.priority ?? DEFAULT_PRIORITY,
        description: input.description ?? null,
        parent_task: input.parent_task ?? null,
        is_group: false,
        is_milestone: input.is_milestone ?? false,
        exp_start_date: input.exp_start_date ?? null,
        exp_end_date: input.exp_end_date ?? null,
        expected_time: input.expected_time ?? 0,
        progress: input.progress ?? 0,
        completed_on: null,
        completed_by: null,
        review_date: null,
        closing_date: null,
        act_start_date: null,
        act_end_date: null,
        type: input.type ?? null,
        color: input.color ?? null,
        task_weight: 0,
        company: input.company ?? null,
        department: null,
        actual_time: 0,
        is_template: false,
        assignees: input.assignees ?? [],
        tags: input.tags ?? [],
        dependsOn: input.dependsOn ?? [],
      }
      insertTaskInCache(qc, temp)
    },
    commit: (qc, task) => {
      // drop temp rows, insert the real task
      qc.setQueriesData<unknown>({ queryKey: keys.tasks.all }, (data: unknown) => {
        if (isTaskList(data)) return data.filter((t) => !t.name.startsWith('tmp-'))
        if (isTaskDetail(data)) return { ...data, subtasks: data.subtasks.filter((s) => !s.name.startsWith('tmp-')) }
        return data
      })
      insertTaskInCache(qc, task)
    },
    invalidate: (_vars, task) => (task?.parent_task ? [keys.tasks.detail(task.parent_task)] : []),
  })
}

export interface DeleteTaskVars {
  name: string
  /** When provided, an "Undo" toast re-creates the task (best effort, new name). */
  undoFrom?: Task
}

export function useDeleteTask() {
  return useOptimistic<DeleteTaskVars, void>({
    mutationFn: ({ name }) => getAdapter().tasks.delete(name),
    keys: taskAndProjectKeys,
    apply: (qc, { name }) => removeTaskFromCache(qc, name),
    onSuccess: (_r, { undoFrom }) => {
      if (!undoFrom) return
      toast('Task deleted', {
        action: {
          label: 'Undo',
          onClick: () => {
            void getAdapter()
              .tasks.create({
                subject: undoFrom.subject,
                project: undoFrom.project,
                status: isClosedStatus(undoFrom.status) ? undoFrom.status : 'Open',
                priority: undoFrom.priority,
                description: undoFrom.description,
                parent_task: undoFrom.parent_task,
                exp_start_date: undoFrom.exp_start_date,
                exp_end_date: undoFrom.exp_end_date,
                expected_time: undoFrom.expected_time,
                is_milestone: undoFrom.is_milestone,
                assignees: undoFrom.assignees,
                tags: undoFrom.tags,
              })
              .catch((e: unknown) => toast.error(errorMessage(e)))
          },
        },
      })
    },
  })
}

export interface SetStatusVars {
  name: string
  status: TaskStatus
  /** Previous status (for the Undo toast on completion). */
  previous?: TaskStatus
}

export function useSetStatus() {
  const mutation = useOptimistic<SetStatusVars, Task>({
    mutationFn: ({ name, status }) => getAdapter().tasks.setStatus(name, status),
    keys: taskAndProjectKeys,
    apply: (qc, { name, status }) =>
      patchTaskInCache(qc, name, (t) => {
        const patch: Partial<Task> = { status }
        if (status === 'Completed') {
          patch.progress = 100
          patch.completed_on = today()
          patch.completed_by = t.assignees[0] ?? currentUserId()
        }
        if (isClosedStatus(status)) patch.assignees = []
        if (t.status === 'Completed' && !isClosedStatus(status)) {
          patch.completed_on = null
          patch.completed_by = null
        }
        if (status === 'Working' && !t.act_start_date) patch.act_start_date = today()
        if (status === 'Pending Review' && !t.review_date) patch.review_date = today()
        return stamp(t, patch)
      }),
    commit: (qc, task) => patchTaskInCache(qc, task.name, () => task),
    invalidate: ({ name }) => [keys.comments.list(name)],
  })
  const base = mutation.mutate
  const mutateWithUndo = (vars: SetStatusVars, options?: Parameters<typeof base>[1]) => {
    base(vars, {
      ...options,
      onSuccess: (task, v, ctx, mctx) => {
        if (v.status === 'Completed' && v.previous && v.previous !== 'Completed') {
          const previous = v.previous
          toast.success('Task completed', {
            action: { label: 'Undo', onClick: () => base({ name: v.name, status: previous }) },
          })
        }
        options?.onSuccess?.(task, v, ctx, mctx)
      },
    })
  }
  return { ...mutation, mutate: mutateWithUndo }
}

export interface SetDueVars {
  name: string
  due: string | null
  reason?: string
}

export function useSetDue() {
  return useOptimistic<SetDueVars, Task>({
    mutationFn: ({ name, due, reason }) => getAdapter().tasks.setDue(name, due, reason),
    keys: taskAndProjectKeys,
    apply: (qc, { name, due }) => patchTaskInCache(qc, name, (t) => stamp(t, { exp_end_date: due })),
    commit: (qc, task) => patchTaskInCache(qc, task.name, () => task),
    invalidate: ({ name }) => [keys.comments.list(name), keys.tasks.versions(name)],
  })
}

export interface AssignVars {
  name: string
  users: string[]
}

export function useAssign() {
  return useOptimistic<AssignVars, Task>({
    mutationFn: ({ name, users }) => getAdapter().tasks.assign(name, users),
    keys: taskAndProjectKeys,
    apply: (qc, { name, users }) => patchTaskInCache(qc, name, (t) => ({ ...t, assignees: [...new Set([...t.assignees, ...users])] })),
    commit: (qc, task) => patchTaskInCache(qc, task.name, () => task),
    invalidate: () => [keys.notifications.all],
  })
}

export interface UnassignVars {
  name: string
  user: string
}

export function useUnassign() {
  return useOptimistic<UnassignVars, Task>({
    mutationFn: ({ name, user }) => getAdapter().tasks.unassign(name, user),
    keys: taskKeys,
    apply: (qc, { name, user }) => patchTaskInCache(qc, name, (t) => ({ ...t, assignees: t.assignees.filter((a) => a !== user) })),
    commit: (qc, task) => patchTaskInCache(qc, task.name, () => task),
  })
}

export interface SetDependenciesVars {
  name: string
  dependsOn: string[]
}

export function useSetDependencies() {
  return useOptimistic<SetDependenciesVars, Task>({
    mutationFn: ({ name, dependsOn }) => getAdapter().tasks.setDependencies(name, dependsOn),
    keys: taskKeys,
    apply: (qc, { name, dependsOn }) => patchTaskInCache(qc, name, (t) => stamp(t, { dependsOn: [...dependsOn] })),
    commit: (qc, task) => patchTaskInCache(qc, task.name, () => task),
  })
}

export interface BulkUpdateVars {
  names: string[]
  patch: Partial<TaskFields>
}

export function useBulkUpdate() {
  return useOptimistic<BulkUpdateVars, Task[]>({
    mutationFn: ({ names, patch }) => getAdapter().tasks.bulkUpdate(names, patch),
    keys: taskAndProjectKeys,
    apply: (qc, { names, patch }) => {
      for (const name of names) {
        patchTaskInCache(qc, name, (t) => {
          const next = stamp(t, patch)
          if (patch.status && isClosedStatus(patch.status)) next.assignees = []
          if (patch.status === 'Completed') next.progress = 100
          return next
        })
      }
    },
    commit: (qc, tasks) => {
      for (const task of tasks) patchTaskInCache(qc, task.name, () => task)
    },
    invalidate: ({ names }) => names.map((n) => keys.comments.list(n)),
  })
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

function patchComments(qc: QueryClient, task: string, updater: (list: Comment[]) => Comment[]): void {
  qc.setQueryData<Comment[] | undefined>(keys.comments.list(task), (list) => (list ? updater(list) : list))
  qc.setQueryData<TaskDetail | undefined>(keys.tasks.detail(task), (detail) => (detail ? { ...detail, comments: updater(detail.comments) } : detail))
}

export interface AddCommentVars {
  task: string
  html: string
}

export function useAddComment() {
  return useOptimistic<AddCommentVars, Comment>({
    requireEdit: false,
    mutationFn: ({ task, html }) => getAdapter().comments.add(task, html),
    keys: ({ task }) => [keys.comments.list(task), keys.tasks.detail(task)],
    apply: (qc, { task, html }) => {
      const me = useSession.getState().user
      const now = nowDateTime()
      const temp: Comment = {
        name: `tmp-${Date.now().toString(36)}`,
        content: html,
        comment_email: me?.name ?? '',
        comment_by: me?.full_name ?? '',
        creation: now,
        modified: now,
        reference_doctype: 'Task',
        reference_name: task,
        comment_type: 'Comment',
      }
      patchComments(qc, task, (list) => [...list, temp])
    },
    commit: (qc, comment, { task }) => patchComments(qc, task, (list) => [...list.filter((c) => !c.name.startsWith('tmp-')), comment]),
    invalidate: () => [keys.notifications.all],
  })
}

export interface UpdateCommentVars {
  task: string
  id: string
  html: string
}

export function useUpdateComment() {
  return useOptimistic<UpdateCommentVars, Comment>({
    requireEdit: false,
    mutationFn: ({ id, html }) => getAdapter().comments.update(id, html),
    keys: ({ task }) => [keys.comments.list(task), keys.tasks.detail(task)],
    apply: (qc, { task, id, html }) => patchComments(qc, task, (list) => list.map((c) => (c.name === id ? { ...c, content: html, modified: nowDateTime() } : c))),
    commit: (qc, comment, { task }) => patchComments(qc, task, (list) => list.map((c) => (c.name === comment.name ? comment : c))),
  })
}

export interface DeleteCommentVars {
  task: string
  id: string
}

export function useDeleteComment() {
  return useOptimistic<DeleteCommentVars, void>({
    requireEdit: false,
    mutationFn: ({ id }) => getAdapter().comments.remove(id),
    keys: ({ task }) => [keys.comments.list(task), keys.tasks.detail(task)],
    apply: (qc, { task, id }) => patchComments(qc, task, (list) => list.filter((c) => c.name !== id)),
  })
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

export interface TagVars {
  task: string
  tag: string
}

export function useAddTag() {
  return useOptimistic<TagVars, void>({
    mutationFn: ({ task, tag }) => getAdapter().tags.add(task, tag),
    keys: () => [keys.tasks.all, keys.tags.all],
    apply: (qc, { task, tag }) => patchTaskInCache(qc, task, (t) => (t.tags.includes(tag) ? t : { ...t, tags: [...t.tags, tag] })),
  })
}

export function useRemoveTag() {
  return useOptimistic<TagVars, void>({
    mutationFn: ({ task, tag }) => getAdapter().tags.remove(task, tag),
    keys: () => [keys.tasks.all, keys.tags.all],
    apply: (qc, { task, tag }) => patchTaskInCache(qc, task, (t) => ({ ...t, tags: t.tags.filter((x) => x !== tag) })),
  })
}

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

export interface UploadVars {
  task: string
  file: File
}

export function useUploadAttachment() {
  return useOptimistic<UploadVars, Attachment>({
    mutationFn: ({ task, file }) => getAdapter().files.upload(task, file),
    keys: ({ task }) => [keys.tasks.detail(task)],
    commit: (qc, attachment, { task }) =>
      qc.setQueryData<TaskDetail | undefined>(keys.tasks.detail(task), (d) => (d ? { ...d, attachments: [...d.attachments, attachment] } : d)),
  })
}

export interface RemoveAttachmentVars {
  task: string
  fileName: string
}

export function useRemoveAttachment() {
  return useOptimistic<RemoveAttachmentVars, void>({
    mutationFn: ({ fileName }) => getAdapter().files.remove(fileName),
    keys: ({ task }) => [keys.tasks.detail(task)],
    apply: (qc, { task, fileName }) =>
      qc.setQueryData<TaskDetail | undefined>(keys.tasks.detail(task), (d) => (d ? { ...d, attachments: d.attachments.filter((a) => a.name !== fileName) } : d)),
  })
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

export function useAddTimeEntry() {
  return useOptimistic<NewTimeEntry, TimeEntry>({
    requireEdit: false,
    mutationFn: (e) => getAdapter().time.add(e),
    keys: (e) => [keys.time.all, keys.tasks.detail(e.task)],
    apply: (qc, e) => {
      const me = useSession.getState().user
      const date = e.date ?? today()
      const temp: TimeEntry = {
        name: `tmp-${Date.now().toString(36)}`,
        row: `tmp-row-${Date.now().toString(36)}`,
        task: e.task,
        project: e.project ?? null,
        hours: e.hours,
        from_time: e.from_time ?? null,
        to_time: e.to_time ?? null,
        description: e.description ?? null,
        user: e.user ?? me?.name ?? '',
        employee: me?.employee ?? null,
        date,
        activity_type: e.activity_type ?? null,
        docstatus: 0,
      }
      qc.setQueriesData<TimeEntry[] | undefined>({ queryKey: keys.time.all }, (list) => (list ? [temp, ...list] : list))
      qc.setQueryData<TaskDetail | undefined>(keys.tasks.detail(e.task), (d) => (d ? { ...d, timeEntries: [temp, ...d.timeEntries] } : d))
    },
  })
}

export interface RemoveTimeEntryVars {
  /** Timesheet Detail row name. */
  id: string
  task?: string
}

export function useRemoveTimeEntry() {
  return useOptimistic<RemoveTimeEntryVars, void>({
    requireEdit: false,
    mutationFn: ({ id }) => getAdapter().time.remove(id),
    keys: ({ task }) => [keys.time.all, ...(task ? [keys.tasks.detail(task)] : [])],
    apply: (qc, { id, task }) => {
      qc.setQueriesData<TimeEntry[] | undefined>({ queryKey: keys.time.all }, (list) => (list ? list.filter((e) => e.row !== id) : list))
      if (task) qc.setQueryData<TaskDetail | undefined>(keys.tasks.detail(task), (d) => (d ? { ...d, timeEntries: d.timeEntries.filter((e) => e.row !== id) } : d))
    },
  })
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export function useMarkRead() {
  return useOptimistic<{ id: string }, void>({
    requireEdit: false,
    mutationFn: ({ id }) => getAdapter().notifications.markRead(id),
    keys: () => [keys.notifications.all],
    apply: (qc, { id }) =>
      qc.setQueryData<AppNotification[] | undefined>(keys.notifications.all, (list) => (list ? list.map((n) => (n.name === id ? { ...n, read: true } : n)) : list)),
  })
}

export function useMarkAllRead() {
  return useOptimistic<void, void>({
    requireEdit: false,
    mutationFn: () => getAdapter().notifications.markAllRead(),
    keys: () => [keys.notifications.all],
    apply: (qc) => qc.setQueryData<AppNotification[] | undefined>(keys.notifications.all, (list) => (list ? list.map((n) => ({ ...n, read: true })) : list)),
  })
}

// ---------------------------------------------------------------------------
// Projects / spaces
// ---------------------------------------------------------------------------

export function useCreateProject() {
  return useOptimistic<NewProject, Project>({
    mutationFn: (input) => getAdapter().projects.create(input),
    keys: () => [keys.projects.all, keys.spaces.all],
    commit: (qc, project) => qc.setQueryData(keys.projects.detail(project.name), project),
  })
}

export interface UpdateProjectVars {
  name: string
  patch: Partial<ProjectFields>
}

export function useUpdateProject() {
  return useOptimistic<UpdateProjectVars, Project>({
    mutationFn: ({ name, patch }) => getAdapter().projects.update(name, patch),
    keys: () => [keys.projects.all],
    apply: (qc, { name, patch }) => patchProjectInCache(qc, name, (p) => ({ ...p, ...patch, modified: nowDateTime() })),
    commit: (qc, project) => patchProjectInCache(qc, project.name, () => project),
  })
}

export interface SetMembersVars {
  name: string
  users: string[]
}

export function useSetMembers() {
  return useOptimistic<SetMembersVars, Project>({
    mutationFn: ({ name, users }) => getAdapter().projects.setMembers(name, users),
    keys: () => [keys.projects.all],
    apply: (qc, { name, users }) => {
      const known = qc.getQueryData<Array<{ name: string; full_name: string; user_image: string | null }>>(keys.users.all) ?? []
      patchProjectInCache(qc, name, (p) => ({
        ...p,
        memberIds: [...users],
        users: users.map((u) => {
          const existing = p.users.find((x) => x.user === u)
          const k = known.find((x) => x.name === u)
          return existing ?? { user: u, full_name: k?.full_name ?? u, email: u, image: k?.user_image ?? null }
        }),
      }))
    },
    commit: (qc, project) => patchProjectInCache(qc, project.name, () => project),
    invalidate: () => [keys.admin.all],
  })
}

export function useDeleteProject() {
  return useOptimistic<{ name: string }, void>({
    mutationFn: ({ name }) => getAdapter().projects.delete(name),
    keys: () => [keys.projects.all, keys.tasks.all],
    apply: (qc, { name }) => {
      qc.setQueriesData<unknown>({ queryKey: keys.projects.all }, (data: unknown) => (Array.isArray(data) ? (data as Project[]).filter((p) => p.name !== name) : data))
      qc.removeQueries({ queryKey: keys.projects.detail(name) })
    },
  })
}

export function useCreateSpace() {
  return useOptimistic<{ name: string }, Space>({
    mutationFn: ({ name }) => getAdapter().spaces.create(name),
    keys: () => [keys.spaces.all],
    commit: (qc, space) => qc.setQueryData<Space[] | undefined>(keys.spaces.all, (list) => (list && !list.some((s) => s.name === space.name) ? [...list, space] : list)),
  })
}

// ---------------------------------------------------------------------------
// Meetings
// ---------------------------------------------------------------------------

export function useCreateMeeting() {
  return useOptimistic<NewMeeting, Meeting>({
    mutationFn: (m) => getAdapter().meetings.create(m),
    keys: () => [keys.meetings.all],
    commit: (qc, meeting) => qc.setQueryData(keys.meetings.detail(meeting.name), meeting),
  })
}

export interface UpdateMeetingVars {
  id: string
  patch: Partial<Omit<Meeting, 'name'>>
}

export function useUpdateMeeting() {
  return useOptimistic<UpdateMeetingVars, Meeting>({
    mutationFn: ({ id, patch }) => getAdapter().meetings.update(id, patch),
    keys: () => [keys.meetings.all],
    apply: (qc, { id, patch }) => {
      qc.setQueriesData<unknown>({ queryKey: keys.meetings.all }, (data: unknown) => {
        if (Array.isArray(data)) return (data as Meeting[]).map((m) => (m.name === id ? { ...m, ...patch } : m))
        if (typeof data === 'object' && data !== null && (data as Meeting).name === id) return { ...(data as Meeting), ...patch }
        return data
      })
    },
    commit: (qc, meeting) => qc.setQueryData(keys.meetings.detail(meeting.name), meeting),
  })
}

// ---------------------------------------------------------------------------
// Follow / settings / admin
// ---------------------------------------------------------------------------

export function useSetFollow() {
  return useOptimistic<{ task: string; on: boolean }, void>({
    requireEdit: false,
    mutationFn: ({ task, on }) => getAdapter().follow.set(task, on),
    keys: ({ task }) => [keys.follow(task), keys.tasks.detail(task)],
    apply: (qc, { task, on }) => {
      qc.setQueryData(keys.follow(task), on)
      qc.setQueryData<TaskDetail | undefined>(keys.tasks.detail(task), (d) => (d ? { ...d, isFollowed: on } : d))
    },
  })
}

export function useSaveSetting<T>() {
  return useOptimistic<{ key: string; value: T }, void>({
    requireEdit: false,
    mutationFn: ({ key, value }) => getAdapter().settings.set(key, value),
    keys: ({ key }) => [keys.settings(key)],
    apply: (qc, { key, value }) => qc.setQueryData(keys.settings(key), value),
  })
}

export function useApplyPermissionPlan() {
  return useOptimistic<PermissionPlan, ApplyResult>({
    mutationFn: (plan) => getAdapter().admin.applyPermissionPlan(plan),
    keys: () => [keys.admin.all],
  })
}

export function useEnsureTrackChanges() {
  return useOptimistic<void, void>({
    mutationFn: () => getAdapter().admin.ensureTrackChanges(),
    keys: () => [keys.admin.all],
  })
}

export function useSetUserPermission() {
  return useOptimistic<{ user: string; project: string; on: boolean }, void>({
    mutationFn: ({ user, project, on }) => getAdapter().admin.setUserPermission(user, project, on),
    keys: () => [keys.admin.all],
  })
}
