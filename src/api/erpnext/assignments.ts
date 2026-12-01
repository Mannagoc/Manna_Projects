/**
 * Assignments (ARCHITECTURE §14 item 22):
 *  - `frappe.desk.form.assign_to.add({assign_to: [emails], doctype: "Task", name, description, date, priority})`
 *  - `frappe.desk.form.assign_to.remove(doctype, name, assign_to)`
 * Both only check read on the task (the UI hides the controls for members).
 * After an assignment the missing users are added to `Project.users` when the
 * caller can edit (best-effort, failures ignored).
 */
import type { Task, TaskPriority } from '@/domain/types'
import { dateOnly } from '@/domain/dates'
import type { ErpContext } from './context'
import { ensureProjectMembers } from './projects'

export function todoPriority(priority: TaskPriority | null | undefined): 'High' | 'Medium' | 'Low' {
  if (priority === 'Urgent' || priority === 'High') return 'High'
  if (priority === 'Low') return 'Low'
  return 'Medium'
}

export interface AssignToResult {
  owner: string
  name: string
}

export async function addAssignees(ctx: ErpContext, task: Pick<Task, 'name' | 'subject' | 'exp_end_date' | 'priority' | 'project'>, users: string[]): Promise<AssignToResult[]> {
  const assignTo = [...new Set(users.map((u) => u.trim()).filter(Boolean))]
  if (assignTo.length === 0) return []
  const result = await ctx.client.call<AssignToResult[] | null>('frappe.desk.form.assign_to.add', {
    doctype: 'Task',
    name: task.name,
    assign_to: assignTo,
    description: task.subject,
    date: dateOnly(task.exp_end_date) ?? ctx.today(),
    priority: todoPriority(task.priority),
  })
  await ensureProjectMembers(ctx, task.project, assignTo)
  return Array.isArray(result) ? result : []
}

export async function removeAssignee(ctx: ErpContext, name: string, user: string): Promise<void> {
  await ctx.client.call('frappe.desk.form.assign_to.remove', { doctype: 'Task', name, assign_to: user })
}
