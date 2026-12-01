/**
 * Comments (ARCHITECTURE §14 item 20):
 *  - members cannot `get_list` Comment → read via `getdoc` → `docinfo.comments`
 *  - add: `frappe.desk.form.utils.add_comment` (needs read on the task;
 *    `comment_email`/`comment_by` are required strings but ignored)
 *  - update: `frappe.desk.form.utils.update_comment(name, content)` (owner only)
 *  - remove: `frappe.client.delete("Comment", name)` — 403 for members (surfaced)
 */
import type { CommentsAdapter } from '../adapter'
import type { Comment } from '@/domain/types'
import type { DocinfoWire } from '../frappe/client'
import { type CommentWire, toComment } from '../frappe/wire'
import { type ErpContext, bestEffort, validationError } from './context'

function byCreation(a: Comment, b: Comment): number {
  return a.creation < b.creation ? -1 : a.creation > b.creation ? 1 : 0
}

/** `docinfo.comments` → domain comments (type Comment only, oldest first). */
export function commentsFromDocinfo(docinfo: DocinfoWire, task: string): Comment[] {
  const rows = (docinfo.comments ?? []) as unknown as CommentWire[]
  return rows
    .filter((c) => c && typeof c.name === 'string' && (c.comment_type ?? 'Comment') === 'Comment')
    .map((c) => toComment(c, { reference_doctype: 'Task', reference_name: task, users: docinfo.user_info }))
    .sort(byCreation)
}

export async function addComment(ctx: ErpContext, task: string, html: string): Promise<Comment> {
  const me = await ctx.requireSession()
  const content = html?.trim()
  if (!content) throw validationError('Comment cannot be empty')
  const saved = await ctx.client.call<CommentWire>('frappe.desk.form.utils.add_comment', {
    reference_doctype: 'Task',
    reference_name: task,
    content,
    comment_email: me.name,
    comment_by: me.full_name,
  })
  const wire: CommentWire = saved && typeof saved === 'object' ? saved : { name: '', content }
  return toComment(
    { ...wire, comment_email: wire.comment_email ?? me.name, comment_by: wire.comment_by ?? me.full_name, creation: wire.creation ?? ctx.nowDateTime() },
    { reference_doctype: 'Task', reference_name: task },
  )
}

export function createComments(ctx: ErpContext): CommentsAdapter {
  return {
    async list(task) {
      await ctx.requireSession()
      const { docinfo } = await ctx.client.getDocinfo('Task', task)
      ctx.rememberUserInfo(docinfo.user_info)
      return commentsFromDocinfo(docinfo, task)
    },

    async add(task, html) {
      return addComment(ctx, task, html)
    },

    async update(id, html) {
      const me = await ctx.requireSession()
      const content = html?.trim()
      if (!content) throw validationError('Comment cannot be empty')
      await ctx.client.call('frappe.desk.form.utils.update_comment', { name: id, content })
      // Members cannot read Comment docs directly; synthesise when the read is refused.
      const doc = await bestEffort(() => ctx.client.getDoc<CommentWire>('Comment', id), null)
      const now = ctx.nowDateTime()
      return toComment(
        doc
          ? { ...doc, content: doc.content ?? content, modified: doc.modified ?? now }
          : { name: id, content, comment_email: me.name, comment_by: me.full_name, creation: now, modified: now, comment_type: 'Comment' },
        { reference_doctype: doc?.reference_doctype ?? 'Task', reference_name: doc?.reference_name ?? '' },
      )
    },

    async remove(id) {
      await ctx.requireSession()
      await ctx.client.deleteDoc('Comment', id)
    },
  }
}
