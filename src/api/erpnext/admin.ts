/**
 * Setup / diagnostics (ARCHITECTURE §5, §14 items 9, 30, 31; permissions-model.md §5).
 *
 *  - diagnostics: `frappe.utils.change_log.get_versions`, logged user + roles,
 *    Task/Project `track_changes` via `getdoctype`, counts via `get_count`,
 *    Employee link, overdue-scheduler evidence (an `Overdue` task exists, or no
 *    open task is past due)
 *  - permissions(doctype): `permission_manager.get_permissions`
 *  - applyPermissionPlan: `permission_manager.add` / `update` / `remove`
 *    (System Manager only) with the ordering rules of §14 item 30
 *  - ensureTrackChanges: insert Property Setter docs for Task and Project
 *  - userPermissions / setUserPermission: `User Permission` rows with `allow = Project` only
 */
import type { AdminAdapter } from '../adapter'
import type { ApplyResult, Diagnostics, PermRow, PermissionPlan, PermissionStep, UserPerm } from '@/domain/types'
import { errorMessage } from '../adapter'
import { type DocPermWire, type PropertySetterWire, type UserPermissionWire, toPermRow, toUserPerm, trackChangesPropertySetter } from '../frappe/wire'
import { type ErpContext, bestEffort, tolerate } from './context'

const PM = 'frappe.core.page.permission_manager.permission_manager'

type PermFlag = keyof Omit<PermRow, 'doctype' | 'role' | 'permlevel' | 'custom'>

/** Grants: a dependency before its dependant (write before submit, submit before cancel/amend, create before import). */
const ENABLE_ORDER: PermFlag[] = ['read', 'write', 'create', 'delete', 'submit', 'cancel', 'amend', 'import', 'report', 'export', 'share', 'print', 'email', 'if_owner']
/** Revokes: dependants first (cancel/amend before submit, submit before write, import before create). */
const DISABLE_ORDER: PermFlag[] = ['if_owner', 'amend', 'cancel', 'submit', 'import', 'delete', 'create', 'write', 'report', 'export', 'share', 'print', 'email', 'read']

/** The `update` calls for one step, revokes first (in dependency order), then grants. */
export function orderedUpdates(changes: PermissionStep['changes']): Array<{ ptype: PermFlag; value: '0' | '1' }> {
  const out: Array<{ ptype: PermFlag; value: '0' | '1' }> = []
  for (const p of DISABLE_ORDER) if (changes[p] === false) out.push({ ptype: p, value: '0' })
  for (const p of ENABLE_ORDER) if (changes[p] === true) out.push({ ptype: p, value: '1' })
  return out
}

interface VersionsResult {
  [app: string]: { version?: string; title?: string; branch?: string } | string
}

interface DoctypeMeta {
  name?: string
  track_changes?: number | boolean | null
}

async function trackChanges(ctx: ErpContext, doctype: string): Promise<boolean> {
  const meta = await bestEffort(() => ctx.client.getDoctype<DoctypeMeta>(doctype), null)
  return meta?.track_changes === 1 || meta?.track_changes === true
}

async function count(ctx: ErpContext, doctype: string, filters?: Parameters<ErpContext['client']['getCount']>[1]): Promise<number> {
  return bestEffort(() => ctx.client.getCount(doctype, filters), 0)
}

export function createAdmin(ctx: ErpContext): AdminAdapter {
  const { client } = ctx

  return {
    async diagnostics(): Promise<Diagnostics> {
      const me = await ctx.requireSession()
      const today = ctx.today()
      const [versionsRaw, taskTrack, projectTrack, projects, tasks, users, timesheets, events, versions, overdueCount, pastDueOpen, tz] = await Promise.all([
        bestEffort(() => client.call<VersionsResult | null>('frappe.utils.change_log.get_versions', {}), null),
        trackChanges(ctx, 'Task'),
        trackChanges(ctx, 'Project'),
        count(ctx, 'Project'),
        count(ctx, 'Task', [['status', '!=', 'Template']]),
        count(ctx, 'User', [
          ['enabled', '=', 1],
          ['user_type', '=', 'System User'],
        ]),
        count(ctx, 'Timesheet', [['docstatus', '!=', 2]]),
        count(ctx, 'Event', [['event_category', '=', 'Meeting']]),
        count(ctx, 'Version', [['ref_doctype', '=', 'Task']]),
        count(ctx, 'Task', [['status', '=', 'Overdue']]),
        count(ctx, 'Task', [
          ['status', 'in', ['Open', 'Working', 'Pending Review']],
          ['exp_end_date', '<', `${today} 00:00:00`],
        ]),
        bestEffort(() => client.call<{ time_zone?: string } | null>('frappe.client.get_time_zone', {}), null),
      ])

      const versionMap: Record<string, string> = {}
      if (versionsRaw && typeof versionsRaw === 'object') {
        for (const [app, v] of Object.entries(versionsRaw)) {
          versionMap[app] = typeof v === 'string' ? v : (v?.version ?? '')
        }
      }

      const healthy = overdueCount > 0 || pastDueOpen === 0
      const warnings: string[] = []
      if (!taskTrack) warnings.push('Task change tracking is off: deadline history relies on the app\'s own comments until the Setup wizard enables it.')
      if (!projectTrack) warnings.push('Project change tracking is off.')
      if (!healthy) warnings.push(`${pastDueOpen} open task(s) are past due but none is marked Overdue: the nightly scheduler may not be running.`)
      if (!me.employee) warnings.push(`${me.full_name} has no Employee record linked; timesheets are created without an employee.`)
      if (!me.isAdmin) warnings.push('You are not a System Manager: the permission wizard needs one.')

      return {
        versions: versionMap,
        user: me.name,
        roles: me.roles,
        taskTrackChanges: taskTrack,
        projectTrackChanges: projectTrack,
        overdueScheduler: { overdueCount, lastFlip: null, healthy },
        counts: { projects, tasks, users, timesheets, events, versions },
        employee: me.employee,
        timezone: tz?.time_zone ?? null,
        checkedAt: ctx.nowDateTime(),
        warnings,
      }
    },

    async permissions(doctype) {
      await ctx.requireSession()
      const rows = await client.call<DocPermWire[] | null>(`${PM}.get_permissions`, { doctype })
      return (rows ?? []).map((r) => toPermRow(r, doctype)).sort((a, b) => a.role.localeCompare(b.role) || a.permlevel - b.permlevel)
    },

    async applyPermissionPlan(plan: PermissionPlan): Promise<ApplyResult> {
      await ctx.requireSession()
      const result: ApplyResult = { applied: [], failed: [] }
      for (const step of plan.steps) {
        try {
          if (step.action === 'remove') {
            await client.call(`${PM}.remove`, { doctype: step.doctype, role: step.role, permlevel: step.permlevel })
          } else {
            if (step.action === 'add') {
              // creates the row with read=1 (export=1 by default); an existing row only yields an alert
              await client.call(`${PM}.add`, { parent: step.doctype, role: step.role, permlevel: step.permlevel })
            }
            for (const { ptype, value } of orderedUpdates(step.changes)) {
              await client.call(`${PM}.update`, { doctype: step.doctype, role: step.role, permlevel: step.permlevel, ptype, value })
            }
          }
          result.applied.push(step.id)
        } catch (e) {
          result.failed.push({ id: step.id, error: errorMessage(e) })
        }
      }
      return result
    },

    async ensureTrackChanges() {
      await ctx.requireSession()
      for (const docType of ['Task', 'Project']) {
        const existing = await tolerate(
          () =>
            client.getList<PropertySetterWire & { name: string }>('Property Setter', {
              fields: ['name', 'value', 'property_type'],
              filters: [
                ['doc_type', '=', docType],
                ['doctype_or_field', '=', 'DocType'],
                ['property', '=', 'track_changes'],
              ],
              limitPageLength: 1,
            }),
          [] as Array<PropertySetterWire & { name: string }>,
        )
        if (existing[0] && existing[0].value === '1' && (existing[0].property_type ?? 'Check') === 'Check') continue
        // Property Setter.validate replaces an older setter for the same property and clears the doctype cache
        await client.insert({ ...trackChangesPropertySetter(docType) })
      }
    },

    async userPermissions(user) {
      await ctx.requireSession()
      const filters: Array<[string, string, string]> = [['allow', '=', 'Project']]
      if (user) filters.push(['user', '=', user])
      const rows = await client.getList<UserPermissionWire>('User Permission', {
        fields: ['name', 'user', 'allow', 'for_value', 'apply_to_all_doctypes', 'is_default', 'applicable_for'],
        filters,
        orderBy: 'user asc',
        limitPageLength: 0,
      })
      return rows.map<UserPerm>(toUserPerm)
    },

    async setUserPermission(user, project, on) {
      await ctx.requireSession()
      const existing = await client.getList<UserPermissionWire>('User Permission', {
        fields: ['name', 'user', 'allow', 'for_value'],
        filters: [
          ['allow', '=', 'Project'],
          ['user', '=', user],
          ['for_value', '=', project],
        ],
        limitPageLength: 0,
      })
      if (on) {
        if (existing.length > 0) return
        await client.insert({ doctype: 'User Permission', user, allow: 'Project', for_value: project, apply_to_all_doctypes: 1, is_default: 0 })
        return
      }
      // only rows with allow = Project are ever deleted by the app
      for (const row of existing) await client.deleteDoc('User Permission', row.name)
    },
  }
}
