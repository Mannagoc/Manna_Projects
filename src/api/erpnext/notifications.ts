/**
 * Inbox over Notification Log (ARCHITECTURE §14 item 26):
 * `get_notification_logs(limit)` via POST (GET is HTTP-cached 60 s),
 * `mark_as_read(docname)`, `mark_all_as_read()`. The permission query scopes
 * every call to the current user.
 */
import type { NotificationsAdapter } from '../adapter'
import { type NotificationLogWire, toNotification } from '../frappe/wire'
import type { ErpContext } from './context'

const NL = 'frappe.desk.doctype.notification_log.notification_log'

interface LogsResult {
  notification_logs?: NotificationLogWire[]
  user_info?: Record<string, { fullname?: string; image?: string | null }>
}

export function createNotifications(ctx: ErpContext, limit = 50): NotificationsAdapter {
  return {
    async list() {
      await ctx.requireSession()
      const res = await ctx.client.call<LogsResult | null>(`${NL}.get_notification_logs`, { limit })
      ctx.rememberUserInfo(res?.user_info)
      return (res?.notification_logs ?? []).map(toNotification).sort((a, b) => (a.creation < b.creation ? 1 : -1))
    },
    async markRead(id) {
      await ctx.requireSession()
      await ctx.client.call(`${NL}.mark_as_read`, { docname: id })
    },
    async markAllRead() {
      await ctx.requireSession()
      await ctx.client.call(`${NL}.mark_all_as_read`, {})
    },
  }
}
