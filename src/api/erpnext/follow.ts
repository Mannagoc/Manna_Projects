/**
 * Watchers = Document Follow (ARCHITECTURE §14 item 25): silently no-ops
 * unless the doctype tracks changes AND the user enabled document follow in
 * their Notification Settings → best-effort everywhere.
 */
import type { FollowAdapter } from '../adapter'
import { type ErpContext, bestEffort } from './context'

const DF = 'frappe.desk.form.document_follow'

export function createFollow(ctx: ErpContext): FollowAdapter {
  return {
    async is(task) {
      await ctx.requireSession()
      return bestEffort(async () => {
        const { docinfo } = await ctx.client.getDocinfo('Task', task)
        return !!docinfo.is_document_followed
      }, false)
    },
    async set(task, on) {
      await ctx.requireSession()
      await bestEffort(() => ctx.client.call(on ? `${DF}.follow_document` : `${DF}.unfollow_document`, { doctype: 'Task', doc_name: task }), null)
    },
  }
}
