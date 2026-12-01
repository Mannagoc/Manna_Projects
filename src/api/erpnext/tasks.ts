/**
 * Tasks (ARCHITECTURE §6 as corrected by §14).
 *
 *  - list: `get_list` with the full field list (incl. `_assign`, `_user_tags`),
 *    `order_by modified desc`, all rows; `depends_on` is a child table and is
 *    only loaded by `get`
 *  - get: `getdoc` → task + docinfo (comments, assignments, attachments,
 *    permissions, tags, follow) + subtasks + time entries + full Version history
 *  - create: `insert` with explicit `status`/`priority`, `company` copied from
 *    the project, parent made `is_group` first; then assign / tag / dependencies
 *  - update/setStatus/setDue/setDependencies: `set_value` with a dict
 *  - never writes `act_start_date`, `act_end_date`, `actual_time`
 */
import { AdapterError, type TasksAdapter } from '../adapter'
import type { NewTask, Task, TaskDetail, TaskFields, TaskQuery, TaskStatus } from '@/domain/types'
import { DEFAULT_PRIORITY, DEFAULT_STATUS, isClosedStatus, pickTaskFields } from '@/domain/constants'
import { dateOnly, diffDays } from '@/domain/dates'
import { completionComment, dueMovedComment, type NamedUser } from '@/domain/comments'
import type { DocinfoWire, FilterTuple } from '../frappe/client'
import { type FileWire, type TaskWire, type ToDoWire, dependsOnRows, docinfoAssignment, parseTags, taskPatchToWire, toAssignment, toAttachment, toDocPermissions, toTask } from '../frappe/wire'
import { addAssignees, removeAssignee } from './assignments'
import { addComment, commentsFromDocinfo } from './comments'
import { type ErpContext, bestEffort, notFound, tolerate } from './context'
import { listTimeEntries } from './timesheets'
import { assignmentHistory, listVersions, listVersionsFor, versionsForDetail } from './versions'

export const TASK_LIST_FIELDS: string[] = [
  'name',
  'subject',
  'project',
  'status',
  'priority',
  'description',
  'parent_task',
  'is_group',
  'is_milestone',
  'is_template',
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
  'actual_time',
  'type',
  'color',
  'task_weight',
  'company',
  'department',
  'owner',
  'creation',
  'modified',
  'modified_by',
  '_assign',
  '_user_tags',
]

const CLOSED_OR_TEMPLATE = ['Completed', 'Cancelled', 'Template']

export function buildTaskFilters(q: TaskQuery): { filters: FilterTuple[]; orFilters: FilterTuple[] } {
  const filters: FilterTuple[] = []
  const orFilters: FilterTuple[] = []
  if (q.project) filters.push(['project', '=', q.project])
  if (q.projects && q.projects.length > 0) filters.push(['project', 'in', q.projects])
  if (q.assignee) filters.push(['_assign', 'like', `%${q.assignee}%`])
  if (q.parent) filters.push(['parent_task', '=', q.parent])
  if (q.status && q.status.length > 0) filters.push(['status', 'in', q.status])
  else if (q.includeClosed) filters.push(['status', '!=', 'Template'])
  else filters.push(['status', 'not in', CLOSED_OR_TEMPLATE])
  if (q.modifiedSince) filters.push(['modified', '>', q.modifiedSince])
  if (q.search && q.search.trim()) {
    const s = `%${q.search.trim()}%`
    orFilters.push(['subject', 'like', s], ['name', 'like', s])
  }
  return { filters, orFilters }
}

export async function listTasks(ctx: ErpContext, q: TaskQuery): Promise<Task[]> {
  const { filters, orFilters } = buildTaskFilters(q)
  const rows = await ctx.client.getList<TaskWire>('Task', {
    fields: TASK_LIST_FIELDS,
    filters,
    orFilters,
    orderBy: 'modified desc',
    limitPageLength: q.limit && q.limit > 0 ? q.limit : 0,
  })
  return rows.map(toTask)
}

/** One task by name through `get_list` (gives `_assign`/`_user_tags`; `dependsOn` stays empty). */
export async function fetchTask(ctx: ErpContext, name: string): Promise<Task> {
  const rows = await ctx.client.getList<TaskWire>('Task', { fields: TASK_LIST_FIELDS, filters: [['name', '=', name]], limitPageLength: 1 })
  const row = rows[0]
  if (!row) throw notFound('Task', name)
  return toTask(row)
}

async function loadAssignments(ctx: ErpContext, name: string, docinfo: DocinfoWire) {
  const rows = await tolerate(
    () =>
      ctx.client.getList<ToDoWire>('ToDo', {
        fields: ['name', 'allocated_to', 'assigned_by', 'status', 'date', 'creation'],
        filters: [
          ['reference_type', '=', 'Task'],
          ['reference_name', '=', name],
        ],
        orderBy: 'creation asc',
        limitPageLength: 0,
      }),
    null as ToDoWire[] | null,
  )
  if (rows && rows.length > 0) return rows.map(toAssignment)
  return (docinfo.assignments ?? []).map(docinfoAssignment)
}

function namedUsers(ctx: ErpContext, ids: string[]): NamedUser[] {
  return ids.map((id) => ({ name: id, full_name: ctx.fullName(id) }))
}

async function projectCompany(ctx: ErpContext, project: string): Promise<string | null> {
  const rows = await bestEffort(() => ctx.client.getList<{ name: string; company?: string | null }>('Project', { fields: ['name', 'company'], filters: [['name', '=', project]], limitPageLength: 1 }), [])
  return rows[0]?.company ?? null
}

export function createTasks(ctx: ErpContext): TasksAdapter {
  const { client } = ctx

  async function update(name: string, patch: Partial<TaskFields>, opts?: { comment?: string }): Promise<Task> {
    await ctx.requireSession()
    const values = taskPatchToWire(pickTaskFields(patch))
    let task: Task
    if (Object.keys(values).length === 0) task = await fetchTask(ctx, name)
    else task = toTask(await client.setValue<TaskWire>('Task', name, values))
    if (opts?.comment && opts.comment.trim()) await addComment(ctx, name, opts.comment)
    return task
  }

  return {
    async list(q: TaskQuery = {}) {
      await ctx.requireSession()
      return listTasks(ctx, q)
    },

    async get(name): Promise<TaskDetail> {
      await ctx.requireSession()
      const { doc, docinfo } = await client.getDocinfo<TaskWire>('Task', name)
      ctx.rememberUserInfo(docinfo.user_info)
      const task = toTask(doc)
      const [subtasks, timeEntries, versions, assignments] = await Promise.all([
        bestEffort(() => listTasks(ctx, { parent: name, includeClosed: true }), [] as Task[]),
        bestEffort(() => listTimeEntries(ctx, { task: name }), []),
        bestEffort(() => versionsForDetail(ctx, name, docinfo.versions), []),
        bestEffort(() => loadAssignments(ctx, name, docinfo), []),
      ])
      const docinfoTags = parseTags(docinfo.tags)
      return {
        task,
        comments: commentsFromDocinfo(docinfo, name),
        versions,
        assignments,
        attachments: ((docinfo.attachments ?? []) as unknown as FileWire[]).map(toAttachment),
        permissions: toDocPermissions(docinfo.permissions),
        tags: docinfoTags.length > 0 ? docinfoTags : task.tags,
        timeEntries,
        subtasks: subtasks.sort((a, b) => (a.creation < b.creation ? -1 : 1)),
        isFollowed: !!docinfo.is_document_followed,
      }
    },

    async create(input: NewTask) {
      await ctx.requireSession()
      const subject = input.subject?.trim()
      if (!subject) throw new AdapterError('Subject is mandatory', { status: 417, code: 'MandatoryError', serverMessages: ['Subject is mandatory'] })

      let parent: TaskWire | null = null
      if (input.parent_task) {
        const rows = await client.getList<TaskWire>('Task', { fields: ['name', 'is_group', 'project', 'company', 'exp_end_date', 'status'], filters: [['name', '=', input.parent_task]], limitPageLength: 1 })
        parent = rows[0] ?? null
        if (!parent) throw notFound('Task', input.parent_task)
        if (!(parent.is_group === 1 || parent.is_group === true)) await client.setValue('Task', parent.name, { is_group: 1 })
      }

      const project = input.project ?? parent?.project ?? null
      const company = input.company ?? parent?.company ?? (project ? await projectCompany(ctx, project) : null)
      const status: TaskStatus = input.status ?? DEFAULT_STATUS
      const base: Partial<TaskFields> = {
        ...input,
        subject,
        status,
        priority: input.priority ?? DEFAULT_PRIORITY,
        project,
        company,
        parent_task: parent?.name ?? null,
        exp_end_date: input.exp_end_date ?? parent?.exp_end_date ?? null,
        expected_time: input.expected_time ?? 0,
        progress: status === 'Completed' ? 100 : (input.progress ?? 0),
      }
      // never write the timesheet-derived actual dates
      delete base.act_start_date
      delete base.act_end_date
      const doc = { doctype: 'Task', ...taskPatchToWire(pickTaskFields(base)) } as Record<string, unknown> & { doctype: string }
      for (const key of Object.keys(doc)) if (doc[key] === null) delete doc[key]
      if (status === 'Completed') {
        doc.completed_on = input.completed_on ?? ctx.today()
        doc.completed_by = input.completed_by ?? ctx.session?.name ?? null
      }
      let task = toTask(await client.insert<TaskWire>(doc))

      let touched = false
      if (input.assignees && input.assignees.length > 0 && !isClosedStatus(task.status)) {
        await addAssignees(ctx, task, input.assignees)
        touched = true
      }
      for (const tag of input.tags ?? []) {
        const clean = tag.trim()
        if (!clean) continue
        await client.call('frappe.desk.doctype.tag.tag.add_tag', { tag: clean, dt: 'Task', dn: task.name })
        touched = true
      }
      if (input.dependsOn && input.dependsOn.length > 0) {
        const deps = input.dependsOn.filter((d) => d !== task.name)
        if (deps.length > 0) {
          task = toTask(await client.setValue<TaskWire>('Task', task.name, { depends_on: dependsOnRows(deps) }))
        }
      }
      if (touched) {
        const fresh = await fetchTask(ctx, task.name)
        task = { ...fresh, dependsOn: task.dependsOn }
      }
      return task
    },

    update,

    async bulkUpdate(names, patch) {
      const out: Task[] = []
      for (const n of names) out.push(await update(n, patch))
      return out
    },

    async setStatus(name, status) {
      const me = await ctx.requireSession()
      const { doc, docinfo } = await client.getDocinfo<TaskWire>('Task', name)
      ctx.rememberUserInfo(docinfo.user_info)
      const before = toTask(doc)
      const today = ctx.today()
      const patch: Partial<TaskFields> = { status }
      const previousAssignees = [...before.assignees]
      const completing = status === 'Completed' && before.status !== 'Completed'
      const reopening = before.status === 'Completed' && !isClosedStatus(status)

      switch (status) {
        case 'Pending Review':
          if (!before.review_date) patch.review_date = today
          break
        case 'Completed':
          patch.progress = 100
          patch.completed_on = today
          patch.completed_by = previousAssignees[0] ?? me.name
          break
        default:
          break
      }
      if (reopening) {
        patch.completed_on = null
        patch.completed_by = null
      }

      let saved = toTask(await client.setValue<TaskWire>('Task', name, taskPatchToWire(patch)))

      if (reopening && before.progress > 0 && saved.progress !== before.progress) {
        // ERPNext resets progress to 0 on reopen unless progress itself changed in that save; restore it (§6: keep progress)
        saved = (await bestEffort(async () => toTask(await client.setValue<TaskWire>('Task', name, { progress: before.progress })), null)) ?? saved
      }

      if (completing) {
        const due = dateOnly(before.exp_end_date)
        const late = due ? Math.max(0, diffDays(today, due)) : null
        const people = namedUsers(ctx, previousAssignees.length > 0 ? previousAssignees : [me.name])
        await addComment(ctx, name, completionComment(people, today, late))
      }

      // `_assign` is rewritten by the ToDo hooks during the save → re-read the row
      const fresh = await bestEffort(() => fetchTask(ctx, name), null)
      return fresh ? { ...fresh, dependsOn: saved.dependsOn } : saved
    },

    async setDue(name, due, reason) {
      const me = await ctx.requireSession()
      const before = await fetchTask(ctx, name)
      const saved = toTask(await client.setValue<TaskWire>('Task', name, taskPatchToWire({ exp_end_date: due })))
      const newDue = saved.exp_end_date
      if (before.exp_end_date && before.exp_end_date !== (newDue ?? null)) {
        await addComment(ctx, name, dueMovedComment(before.exp_end_date, newDue, { name: me.name, full_name: me.full_name }, reason))
      }
      // saving an end date reschedules dependants → always refetch
      const fresh = await bestEffort(() => fetchTask(ctx, name), null)
      return fresh ? { ...fresh, dependsOn: saved.dependsOn } : saved
    },

    async assign(name, users) {
      await ctx.requireSession()
      const task = await fetchTask(ctx, name)
      await addAssignees(ctx, task, users)
      return fetchTask(ctx, name)
    },

    async unassign(name, user) {
      await ctx.requireSession()
      await removeAssignee(ctx, name, user)
      return fetchTask(ctx, name)
    },

    async setDependencies(name, dependsOn) {
      await ctx.requireSession()
      const deps = dependsOn.filter((d) => d && d !== name)
      return toTask(await client.setValue<TaskWire>('Task', name, { depends_on: dependsOnRows(deps) }))
    },

    async delete(name) {
      await ctx.requireSession()
      await client.deleteDoc('Task', name)
    },

    async versions(name) {
      await ctx.requireSession()
      return listVersions(ctx, name)
    },

    async versionsFor(names) {
      await ctx.requireSession()
      return listVersionsFor(ctx, names)
    },

    async assignmentHistory(names) {
      await ctx.requireSession()
      return assignmentHistory(ctx, names)
    },
  }
}
