/**
 * Spaces (= Project Type) and Projects.
 *
 *  - list: `get_list` with explicit fields, `order_by modified desc`, all rows;
 *    members are loaded with a second `Project User` child query (best-effort)
 *  - get: `frappe.desk.form.load.getdoc` (users table + permissions)
 *  - create: `insert` with `naming_series`, `company` (required), `status Open`,
 *    `is_active Yes`, `percent_complete_method`, `users` rows `{user}`
 *  - update / setMembers: `set_value` (the `users` table is permlevel 1 → managers only)
 */
import type { ProjectsAdapter, SpacesAdapter } from '../adapter'
import type { NewProject, Project, ProjectFields, ProjectQuery, Space } from '@/domain/types'
import { colorForString, pickProjectFields } from '@/domain/constants'
import type { FilterTuple } from '../frappe/client'
import { type ProjectTypeWire, type ProjectUserWire, type ProjectWire, projectPatchToWire, projectUserRows, toProject } from '../frappe/wire'
import { type ErpContext, bestEffort, validationError } from './context'

export const PROJECT_LIST_FIELDS: string[] = [
  'name',
  'project_name',
  'status',
  'project_type',
  'percent_complete',
  'percent_complete_method',
  'expected_start_date',
  'expected_end_date',
  'actual_start_date',
  'actual_end_date',
  'actual_time',
  'is_active',
  'priority',
  'company',
  'department',
  'notes',
  'creation',
  'modified',
  'owner',
]

type ProjectUserRow = ProjectUserWire & { parent: string }

/** Members for a set of projects via the `Project User` child table (parent permission = Project read). */
async function loadMembers(ctx: ErpContext, projectNames: string[]): Promise<Map<string, ProjectUserWire[]>> {
  const out = new Map<string, ProjectUserWire[]>()
  if (projectNames.length === 0) return out
  const rows = await bestEffort(
    () =>
      ctx.client.getList<ProjectUserRow>('Project User', {
        parent: 'Project',
        fields: ['parent', 'user', 'full_name', 'email', 'image'],
        filters: [
          ['parenttype', '=', 'Project'],
          ['parent', 'in', projectNames],
        ],
        orderBy: 'idx asc',
        limitPageLength: 0,
      }),
    [] as ProjectUserRow[],
  )
  for (const r of rows) {
    if (!r.parent || !r.user) continue
    const list = out.get(r.parent) ?? []
    list.push(r)
    out.set(r.parent, list)
  }
  return out
}

export function rememberProject(ctx: ErpContext, p: Project): Project {
  ctx.projectTitles.set(p.name, p.project_name)
  ctx.rememberUsers(p.users.map((u) => ({ name: u.user, full_name: u.full_name, user_image: u.image, enabled: true })))
  return p
}

export async function fetchProject(ctx: ErpContext, name: string): Promise<Project> {
  const { doc, docinfo } = await ctx.client.getDocinfo<ProjectWire>('Project', name)
  ctx.rememberUserInfo(docinfo.user_info)
  return rememberProject(ctx, toProject(doc, docinfo.user_info))
}

/**
 * Replace the member list while keeping the existing child rows (with their
 * `name`) so ERPNext does not re-insert them (a re-inserted row resets
 * `welcome_email_sent` and triggers another welcome email).
 */
export function mergeUserRows(existing: ProjectUserWire[] | null | undefined, users: string[]): Array<Record<string, unknown>> {
  const wanted = projectUserRows(users).map((r) => r.user)
  const keep = (existing ?? []).filter((r) => r && typeof r.user === 'string' && wanted.includes(r.user))
  const present = new Set(keep.map((r) => r.user))
  const added = wanted.filter((u) => !present.has(u)).map((user) => ({ user }))
  return [...(keep as unknown as Array<Record<string, unknown>>), ...added]
}

/** `set_value` on the permlevel-1 `users` table (managers only). */
export async function setProjectUsers(ctx: ErpContext, name: string, users: string[]): Promise<Project> {
  const current = await ctx.client.getDoc<ProjectWire>('Project', name)
  const saved = await ctx.client.setValue<ProjectWire>('Project', name, { users: mergeUserRows(current.users, users) })
  return rememberProject(ctx, toProject(saved))
}

/** Add the given users to `Project.users` when they are missing (ignored when the caller cannot edit). */
export async function ensureProjectMembers(ctx: ErpContext, project: string | null | undefined, users: string[]): Promise<void> {
  if (!project || users.length === 0) return
  if (!ctx.session?.canEdit) return
  await bestEffort(async () => {
    const current = await ctx.client.getDoc<ProjectWire>('Project', project)
    const existing = (current.users ?? []).map((u) => u.user)
    const missing = users.filter((u) => !existing.includes(u))
    if (missing.length === 0) return
    const saved = await ctx.client.setValue<ProjectWire>('Project', project, { users: mergeUserRows(current.users, [...existing, ...missing]) })
    rememberProject(ctx, toProject(saved))
  }, undefined)
}

export function createSpaces(ctx: ErpContext): SpacesAdapter {
  return {
    async list() {
      await ctx.requireSession()
      const rows = await ctx.client.getList<ProjectTypeWire>('Project Type', { fields: ['name', 'description'], orderBy: 'name asc', limitPageLength: 0 })
      return rows.map<Space>((r) => ({ name: r.name, description: r.description ?? null, color: colorForString(r.name) }))
    },
    async create(name) {
      await ctx.requireSession()
      const clean = name.trim()
      if (!clean) throw validationError('Project Type name is mandatory')
      const doc = await ctx.client.insert<ProjectTypeWire>({ doctype: 'Project Type', project_type: clean })
      return { name: doc.name ?? clean, description: doc.description ?? null, color: colorForString(doc.name ?? clean) }
    },
  }
}

export function createProjects(ctx: ErpContext): ProjectsAdapter {
  const { client } = ctx

  return {
    async list(q: ProjectQuery = {}) {
      await ctx.requireSession()
      const filters: FilterTuple[] = []
      if (q.status && q.status.length > 0) filters.push(['status', 'in', q.status])
      if (q.type) filters.push(['project_type', '=', q.type])
      const rows = await client.getList<ProjectWire>('Project', { fields: PROJECT_LIST_FIELDS, filters, orderBy: 'modified desc', limitPageLength: 0 })
      const members = await loadMembers(
        ctx,
        rows.map((r) => r.name),
      )
      return rows.map((r) => rememberProject(ctx, toProject({ ...r, users: members.get(r.name) ?? [] })))
    },

    async get(name) {
      await ctx.requireSession()
      return fetchProject(ctx, name)
    },

    async create(input: NewProject) {
      await ctx.requireSession()
      const projectName = input.project_name?.trim()
      if (!projectName) throw validationError('Project Name is mandatory')
      const doc: Record<string, unknown> & { doctype: string } = {
        doctype: 'Project',
        naming_series: 'PROJ-.####',
        project_name: projectName,
        company: input.company ?? ctx.defaultCompany,
        status: input.status ?? 'Open',
        is_active: input.is_active ?? 'Yes',
        percent_complete_method: input.percent_complete_method ?? 'Task Completion',
        priority: input.priority ?? 'Medium',
      }
      if (input.project_type) doc.project_type = input.project_type
      if (input.expected_start_date) doc.expected_start_date = input.expected_start_date
      if (input.expected_end_date) doc.expected_end_date = input.expected_end_date
      if (input.notes) doc.notes = input.notes
      if (input.department) doc.department = input.department
      if (input.percent_complete_method === 'Manual' && typeof input.percent_complete === 'number') doc.percent_complete = input.percent_complete
      if (input.users && input.users.length > 0) doc.users = projectUserRows(input.users)
      const saved = await client.insert<ProjectWire>(doc)
      return rememberProject(ctx, toProject(saved))
    },

    async update(name, patch: Partial<ProjectFields>) {
      await ctx.requireSession()
      const values = projectPatchToWire(pickProjectFields(patch))
      if (Object.keys(values).length === 0) return fetchProject(ctx, name)
      const saved = await client.setValue<ProjectWire>('Project', name, values)
      return rememberProject(ctx, toProject(saved))
    },

    async setMembers(name, users) {
      await ctx.requireSession()
      return setProjectUsers(ctx, name, users)
    },

    async delete(name) {
      await ctx.requireSession()
      await client.deleteDoc('Project', name)
      ctx.projectTitles.delete(name)
    },
  }
}
