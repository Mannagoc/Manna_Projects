/**
 * Tags (ARCHITECTURE §14 item 23): `frappe.desk.doctype.tag.tag.add_tag(tag, dt, dn)` /
 * `remove_tag` need write on the task; `_user_tags` is `"a,b"`. The tag list
 * comes from the `Tag` master (role All has read; 403 tolerated → []).
 */
import type { TagsAdapter } from '../adapter'
import { type ErpContext, tolerate } from './context'

interface TagRow {
  name: string
}

export function createTags(ctx: ErpContext): TagsAdapter {
  return {
    async list() {
      await ctx.requireSession()
      const rows = await tolerate(() => ctx.client.getList<TagRow>('Tag', { fields: ['name'], orderBy: 'name asc', limitPageLength: 0 }), [] as TagRow[])
      return rows.map((r) => r.name).filter(Boolean).sort((a, b) => a.localeCompare(b))
    },
    async add(task, tag) {
      await ctx.requireSession()
      const clean = tag.trim()
      if (!clean) return
      await ctx.client.call('frappe.desk.doctype.tag.tag.add_tag', { tag: clean, dt: 'Task', dn: task })
    },
    async remove(task, tag) {
      await ctx.requireSession()
      const clean = tag.trim()
      if (!clean) return
      await ctx.client.call('frappe.desk.doctype.tag.tag.remove_tag', { tag: clean, dt: 'Task', dn: task })
    },
  }
}
