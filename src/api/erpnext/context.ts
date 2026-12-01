/**
 * Shared state for the ERPNext adapter modules: the Frappe client, the
 * signed-in user, a user-name cache (for the comment formatters) and a few
 * helpers for "best-effort" calls (members lack read on several doctypes).
 */
import type { AppUser, SessionUser } from '@/domain/types'
import { nowDateTime as realNow, toDateString, toDateTimeString, today as realToday } from '@/domain/dates'
import { AdapterError, isAdapterError } from '../adapter'
import { type FrappeClient, getFrappeClient } from '../frappe/client'
import { DEFAULT_SITE_DATE_FORMAT, type SiteDateFormat, type UserInfoMap } from '../frappe/wire'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface ErpnextAdapterOptions {
  /** Inject a client (tests). Defaults to the app-wide singleton. */
  client?: FrappeClient
  /** `Project.company` is required; used when the caller does not pick one (LIVE_SITE_FACTS: Manna Group Headquarters). */
  defaultCompany?: string
  /** System Settings `date_format` of the site (Version `data` values are display-formatted). */
  dateFormat?: SiteDateFormat
  /** localStorage mirror for per-user settings; `null` keeps settings in memory only. */
  storage?: StorageLike | null
  /** Clock override (tests). */
  now?: () => Date
}

/** Default company for new projects (LIVE_SITE_FACTS: the only project uses it). */
export const DEFAULT_COMPANY = 'Manna Group Headquarters'
/** Pseudo-doctype key under which per-user settings are stored (`frappe.model.utils.user_settings`). */
export const SETTINGS_DOCTYPE = 'Manna Projects'

export interface ErpContext {
  client: FrappeClient
  defaultCompany: string
  dateFormat: SiteDateFormat
  storage: StorageLike | null
  /** The signed-in user as last built by auth (null before login/restore). */
  session: SessionUser | null
  setSession(user: SessionUser | null): void
  /** Set by the auth module: rebuilds the session from the server cookie. */
  restoreSession: () => Promise<SessionUser | null>
  /** The current user; restores once when unknown; throws 401 when signed out. */
  requireSession(): Promise<SessionUser>
  /** Known users (id → record) for name lookups; filled by users.list, project members and docinfo.user_info. */
  users: Map<string, AppUser>
  rememberUsers(list: AppUser[]): void
  rememberUserInfo(info: UserInfoMap | undefined | null): void
  fullName(id: string): string
  /** Project title cache (`name → project_name`) for search subtitles. */
  projectTitles: Map<string, string>
  today(): string
  nowDateTime(): string
}

export function createContext(options: ErpnextAdapterOptions = {}): ErpContext {
  const now = options.now
  const ctx: ErpContext = {
    client: options.client ?? getFrappeClient(),
    defaultCompany: options.defaultCompany ?? readEnvCompany() ?? DEFAULT_COMPANY,
    dateFormat: options.dateFormat ?? DEFAULT_SITE_DATE_FORMAT,
    storage: options.storage === undefined ? safeLocalStorage() : options.storage,
    session: null,
    setSession(user) {
      ctx.session = user
    },
    restoreSession: async () => null,
    async requireSession() {
      if (ctx.session) return ctx.session
      const restored = await ctx.restoreSession()
      if (!restored) throw new AdapterError('Not signed in', { status: 401, code: 'AuthenticationError' })
      return restored
    },
    users: new Map(),
    rememberUsers(list) {
      for (const u of list) if (u?.name) ctx.users.set(u.name, u)
    },
    rememberUserInfo(info) {
      if (!info) return
      for (const [id, v] of Object.entries(info)) {
        if (!id || !v) continue
        const existing = ctx.users.get(id)
        ctx.users.set(id, {
          name: id,
          full_name: v.fullname ?? existing?.full_name ?? id,
          user_image: v.image ?? existing?.user_image ?? null,
          enabled: existing?.enabled ?? true,
        })
      }
    },
    fullName(id) {
      return ctx.users.get(id)?.full_name ?? (ctx.session?.name === id ? ctx.session.full_name : id)
    },
    projectTitles: new Map(),
    today: () => (now ? toDateString(now()) : realToday()),
    nowDateTime: () => (now ? toDateTimeString(now()) : realNow()),
  }
  return ctx
}

function readEnvCompany(): string | null {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    const v = env?.VITE_DEFAULT_COMPANY
    return v && v.trim() ? v.trim() : null
  } catch {
    return null
  }
}

function safeLocalStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const probe = '__manna_probe__'
      window.localStorage.setItem(probe, '1')
      window.localStorage.removeItem(probe)
      return window.localStorage
    }
  } catch {
    /* private mode / blocked */
  }
  return null
}

// ---------------------------------------------------------------------------
// Error tolerance helpers
// ---------------------------------------------------------------------------

/** Statuses that mean "this user/site cannot do that" rather than "something broke". */
const TOLERABLE_STATUSES = new Set([403, 404, 417, 501])

/**
 * Run a call that members may not be allowed to make. Permission / missing-method
 * failures (403, 404, 417 "Failed to get method", 501) return `fallback`; a
 * signed-out response and other failures still throw.
 */
export async function tolerate<T>(fn: () => Promise<T>, fallback: T, statuses: Iterable<number> = TOLERABLE_STATUSES): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (isAdapterError(e) && !e.isAuth && e.status !== undefined && new Set(statuses).has(e.status)) return fallback
    throw e
  }
}

/** Best effort: swallow every failure except a signed-out response. */
export async function bestEffort<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (isAdapterError(e) && e.isAuth) throw e
    return fallback
  }
}

export function notFound(doctype: string, name: string): AdapterError {
  return new AdapterError(`${doctype} ${name} not found`, { status: 404, code: 'DoesNotExistError' })
}

export function validationError(message: string, ref?: string): AdapterError {
  return new AdapterError(message, { status: 417, code: 'ValidationError', serverMessages: [message], ref })
}

/** Split a long `in` list into chunks (keeps request bodies small). */
export function chunk<T>(items: T[], size = 200): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export function unique<T>(items: Iterable<T>): T[] {
  return [...new Set(items)]
}
