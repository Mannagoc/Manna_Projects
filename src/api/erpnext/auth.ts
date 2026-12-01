/**
 * Sign-in / sign-out / session restore and the `SessionUser` build
 * (ARCHITECTURE §14 item 18; permissions-model.md §6).
 *
 *  - email: `frappe.auth.get_logged_user`
 *  - profile: `GET /api/resource/User/<email>` (members get 403 or a doc with
 *    `roles` stripped — tolerated), then a `User` get_list by name
 *  - roles: `frappe.core.doctype.user.user.get_current_user_roles` when it
 *    exists (≥16.52; 16.31 answers 417 "Failed to get method" → fallback to
 *    the profile's `roles` when readable)
 *  - canEdit: `frappe.client.has_permission(Task, "", write)` (doctype-level)
 *  - isAdmin: roles include System Manager/Administrator when readable, else
 *    `has_permission(Custom DocPerm, "", create)`
 *  - employee: `Employee` get_list where `user_id = email` (403 tolerated)
 */
import type { AuthAdapter } from '../adapter'
import { AdapterError, isAdapterError } from '../adapter'
import type { SessionUser } from '@/domain/types'
import { ADMIN_ROLES, PM_ROLES } from '@/domain/constants'
import type { UserWire } from '../frappe/wire'
import { type ErpContext, bestEffort, tolerate } from './context'

interface EmployeeRow {
  name: string
}

async function loadProfile(ctx: ErpContext, email: string): Promise<UserWire> {
  const { client } = ctx
  const viaResource = await bestEffort(() => client.getResource<UserWire>('User', email), null)
  if (viaResource && viaResource.name) return viaResource
  const rows = await bestEffort(
    () => client.getList<UserWire>('User', { fields: ['name', 'full_name', 'user_image', 'enabled'], filters: [['name', '=', email]], limitPageLength: 1 }),
    [],
  )
  if (rows[0]) return rows[0]
  const cached = ctx.users.get(email)
  return { name: email, full_name: cached?.full_name ?? email, user_image: cached?.user_image ?? null, enabled: 1 }
}

async function loadRoles(ctx: ErpContext, profile: UserWire): Promise<string[]> {
  const viaRpc = await tolerate(() => ctx.client.call<unknown>('frappe.core.doctype.user.user.get_current_user_roles', {}), null, [403, 404, 417, 500, 501])
  if (Array.isArray(viaRpc)) return viaRpc.filter((r): r is string => typeof r === 'string')
  if (Array.isArray(profile.roles)) return profile.roles.map((r) => (typeof r === 'string' ? r : r?.role)).filter((r): r is string => typeof r === 'string' && r !== '')
  return []
}

async function loadEmployee(ctx: ErpContext, email: string): Promise<string | null> {
  const rows = await bestEffort(
    () => ctx.client.getList<EmployeeRow>('Employee', { fields: ['name'], filters: [['user_id', '=', email], ['status', '=', 'Active']], limitPageLength: 1 }),
    [] as EmployeeRow[],
  )
  if (rows[0]?.name) return rows[0].name
  const any = await bestEffort(() => ctx.client.getList<EmployeeRow>('Employee', { fields: ['name'], filters: [['user_id', '=', email]], limitPageLength: 1 }), [] as EmployeeRow[])
  return any[0]?.name ?? null
}

/** Build the `SessionUser` for the cookie session (throws 401 when it is Guest). */
export async function buildSessionUser(ctx: ErpContext, knownEmail?: string): Promise<SessionUser> {
  const { client } = ctx
  const email = knownEmail ?? (await client.getLoggedUser({ silentAuth: true }))
  if (!email || email === 'Guest') throw new AdapterError('Not signed in', { status: 401, code: 'AuthenticationError' })

  const profile = await loadProfile(ctx, email)
  const [roles, canWriteTask, employee] = await Promise.all([
    loadRoles(ctx, profile),
    bestEffort(() => client.hasPermission('Task', '', 'write'), false),
    loadEmployee(ctx, email),
  ])

  const hasRole = (list: readonly string[]) => roles.some((r) => list.includes(r))
  const rolesReadable = roles.length > 0
  const canEdit = hasRole(PM_ROLES) || canWriteTask
  const isAdmin = rolesReadable ? hasRole(ADMIN_ROLES) : await bestEffort(() => client.hasPermission('Custom DocPerm', '', 'create'), false)

  const user: SessionUser = {
    name: email,
    full_name: profile.full_name ?? email,
    user_image: profile.user_image ?? null,
    enabled: profile.enabled === undefined || profile.enabled === null ? true : profile.enabled === 1 || profile.enabled === true,
    roles,
    canEdit,
    isAdmin,
    employee,
    mode: 'erpnext',
  }
  ctx.rememberUsers([user])
  ctx.setSession(user)
  return user
}

export function createAuth(ctx: ErpContext): AuthAdapter {
  const restore = async (): Promise<SessionUser | null> => {
    let email: string
    try {
      email = await ctx.client.getLoggedUser({ silentAuth: true })
    } catch (e) {
      if (isAdapterError(e) && (e.isAuth || e.isPermission)) {
        ctx.setSession(null)
        return null
      }
      throw e
    }
    if (!email || email === 'Guest') {
      ctx.setSession(null)
      return null
    }
    return buildSessionUser(ctx, email)
  }
  ctx.restoreSession = restore

  return {
    async login(email, password) {
      const usr = email.trim()
      if (!usr || !password) throw new AdapterError('Email and password are required', { status: 401, code: 'AuthenticationError' })
      const res = await ctx.client.login(usr, password)
      if (res && typeof res.message === 'string' && /password reset/i.test(res.message)) {
        throw new AdapterError('Your password must be reset before you can sign in. Use the ERPNext login page.', { status: 401, code: 'AuthenticationError' })
      }
      ctx.users.clear()
      return buildSessionUser(ctx)
    },

    async logout() {
      try {
        await ctx.client.logout()
      } finally {
        ctx.setSession(null)
        ctx.users.clear()
      }
    },

    restore,
  }
}
