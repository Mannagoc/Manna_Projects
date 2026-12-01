/**
 * `DataAdapter` over the live ERPNext site (Frappe 16.31 / ERPNext 16.32).
 * Every module maps domain calls to the exact Frappe RPCs listed in
 * ARCHITECTURE §14 and docs/reference/*.md.
 */
import type { DataAdapter } from '../adapter'
import { createAdmin } from './admin'
import { createAuth } from './auth'
import { createComments } from './comments'
import { type ErpContext, type ErpnextAdapterOptions, createContext } from './context'
import { createFiles } from './files'
import { createFollow } from './follow'
import { createMeetings } from './meetings'
import { createNotifications } from './notifications'
import { createProjects, createSpaces } from './projects'
import { createSearch } from './search'
import { createSettings } from './settings'
import { createTags } from './tags'
import { createTasks } from './tasks'
import { createTime } from './timesheets'
import { createUsers } from './users'

export interface ErpnextAdapter extends DataAdapter {
  mode: 'erpnext'
  /** Shared state (tests / devtools). */
  context: ErpContext
}

export function createErpnextAdapter(options: ErpnextAdapterOptions = {}): ErpnextAdapter {
  const ctx = createContext(options)
  return {
    mode: 'erpnext',
    context: ctx,
    auth: createAuth(ctx),
    users: createUsers(ctx),
    spaces: createSpaces(ctx),
    projects: createProjects(ctx),
    tasks: createTasks(ctx),
    comments: createComments(ctx),
    tags: createTags(ctx),
    files: createFiles(ctx),
    time: createTime(ctx),
    notifications: createNotifications(ctx),
    meetings: createMeetings(ctx),
    follow: createFollow(ctx),
    settings: createSettings(ctx),
    admin: createAdmin(ctx),
    search: createSearch(ctx),
  }
}
