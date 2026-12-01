/**
 * Attachments (ARCHITECTURE §14 item 24): `POST /api/method/upload_file`
 * multipart (`file`, `doctype`, `docname`, `is_private=1`) needs write on the
 * task; remove with `frappe.desk.form.utils.remove_attach(fid, dt, dn)`.
 */
import type { FilesAdapter } from '../adapter'
import { type FileWire, toAttachment } from '../frappe/wire'
import type { ErpContext } from './context'

export function createFiles(ctx: ErpContext): FilesAdapter {
  return {
    async upload(task, file) {
      await ctx.requireSession()
      const saved = await ctx.client.uploadFile<FileWire>(file, { doctype: 'Task', docname: task, isPrivate: true })
      return toAttachment(saved)
    },
    async remove(fileName) {
      await ctx.requireSession()
      await ctx.client.call('frappe.desk.form.utils.remove_attach', { fid: fileName, dt: 'Task', dn: '' })
    },
  }
}
