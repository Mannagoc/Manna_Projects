/**
 * Users for pickers (ARCHITECTURE §14 item 19):
 *  - `frappe.client.get_list("User", fields=[name, full_name, user_image, enabled], filters enabled=1, user_type="System User")`
 *    works with the `select` permission every Desk User has
 *  - on 403 fall back to `frappe.desk.search.search_link` (POST; GET is HTTP-cached)
 */
import type { UsersAdapter } from '../adapter'
import type { AppUser } from '@/domain/types'
import { type SearchLinkWire, type UserWire, searchLinkToAppUser, toAppUser } from '../frappe/wire'
import { type ErpContext, tolerate } from './context'

const HIDDEN_USERS = new Set(['Administrator', 'Guest', 'admin@example.com'])

export async function listUsers(ctx: ErpContext): Promise<AppUser[]> {
  const { client } = ctx
  let users = await tolerate(
    async () => {
      const rows = await client.getList<UserWire>('User', {
        fields: ['name', 'full_name', 'user_image', 'enabled'],
        filters: [
          ['enabled', '=', 1],
          ['user_type', '=', 'System User'],
        ],
        orderBy: 'full_name asc',
        limitPageLength: 0,
      })
      return rows.map(toAppUser)
    },
    null as AppUser[] | null,
    [403],
  )
  if (users === null) {
    const rows = await client.call<SearchLinkWire[] | null>('frappe.desk.search.search_link', {
      doctype: 'User',
      txt: '',
      page_length: 500,
      filters: { user_type: 'System User' },
    })
    users = (rows ?? []).map(searchLinkToAppUser)
  }
  const out = users.filter((u) => u.name && !HIDDEN_USERS.has(u.name) && u.enabled).sort((a, b) => a.full_name.localeCompare(b.full_name))
  ctx.rememberUsers(out)
  return out
}

export function createUsers(ctx: ErpContext): UsersAdapter {
  return {
    async list() {
      await ctx.requireSession()
      return listUsers(ctx)
    },
    async me() {
      return ctx.requireSession()
    },
  }
}
