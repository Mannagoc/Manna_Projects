/**
 * Frappe HTTP client (ARCHITECTURE §11 + §14 API rules).
 *
 *  - axios, `baseURL: '/'`, `withCredentials: true`, `Accept: application/json`
 *    (same-origin proxy: Vite in dev, Cloudflare Pages Functions in prod)
 *  - every RPC is `POST /api/method/<dotted>` with a JSON body (writes and
 *    lists alike: a JSON body replaces the query string and GET is rolled back)
 *  - `frappe.client.set_value` always sends `fieldname` as a dict, never `value`
 *  - `limit_page_length: 0` = all rows; `null` is never sent for numeric args
 *  - CSRF: sessions created by `/api/method/login` have no token; send
 *    `X-Frappe-CSRF-Token` only when one is known
 *  - errors → `FrappeError extends AdapterError` (see errors.ts); a signed-out
 *    response (401 or `session_expired`) notifies `onSessionExpired` listeners
 */
import axios, { type AxiosInstance, type AxiosRequestConfig, type AxiosResponse } from 'axios'
import { FrappeError, isFrappeErrorBody, networkError, parseFrappeError } from './errors'

export type { FrappeError } from './errors'
export { parseFrappeError, parseServerMessages, stripHtml as stripErrorHtml } from './errors'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type FilterScalar = string | number | boolean | null
export type FilterValue = FilterScalar | FilterScalar[]
/** `[field, op, value]` or `[doctype, field, op, value]`. */
export type FilterTuple = [string, string, FilterValue] | [string, string, string, FilterValue]
export type Filters = FilterTuple[] | Record<string, FilterValue | [string, FilterValue]>
/** Plain field name, alias (`"subject as title"`) or function dict (`{COUNT: "*", as: "n"}`). */
export type FieldSpec = string | Record<string, unknown>

export interface GetListArgs {
  fields?: FieldSpec[]
  filters?: Filters
  orFilters?: FilterTuple[]
  orderBy?: string
  groupBy?: string
  limitStart?: number
  /** Default `0` = all rows (verified on v16). */
  limitPageLength?: number
  /** Child doctype queries: the parent doctype (permission is checked on it). */
  parent?: string
}

export interface UploadArgs {
  doctype: string
  docname: string
  isPrivate?: boolean
  fieldname?: string
  folder?: string
  /** Original file name override. */
  fileName?: string
}

export interface LoginResult {
  message: string
  full_name?: string
  home_page?: string
}

export interface PermissionResult {
  has_permission: boolean
}

export interface DocinfoWire {
  doctype?: string
  name?: string
  comments?: Array<Record<string, unknown>>
  assignment_logs?: Array<Record<string, unknown>>
  attachment_logs?: Array<Record<string, unknown>>
  assignments?: Array<{ name: string; owner: string; description?: string | null; status?: string }>
  attachments?: Array<Record<string, unknown>>
  versions?: Array<{ name: string; owner: string; creation: string; data: string }>
  permissions?: Record<string, unknown>
  tags?: string | null
  is_document_followed?: string | boolean | null
  shared?: Array<Record<string, unknown>>
  user_info?: Record<string, { fullname?: string; image?: string | null; name?: string; email?: string }>
  [key: string]: unknown
}

export interface GetDocResult<T> {
  doc: T
  docinfo: DocinfoWire
}

export interface FrappeClient {
  /** `POST /api/method/<method>` with a JSON body → `message`. */
  call<T = unknown>(method: string, args?: Record<string, unknown>, opts?: CallOptions): Promise<T>
  /** Same as `call` but returns the whole response body (`docs`, `docinfo`, …). */
  callRaw<T = Record<string, unknown>>(method: string, args?: Record<string, unknown>, opts?: CallOptions): Promise<T>
  /** `GET /api/resource/<doctype>/<name>` → `data` (null fields omitted by the server). */
  getResource<T = Record<string, unknown>>(doctype: string, name: string): Promise<T>
  getList<T = Record<string, unknown>>(doctype: string, args?: GetListArgs): Promise<T[]>
  /** `frappe.client.get` — full doc incl. child tables and nulls. */
  getDoc<T = Record<string, unknown>>(doctype: string, name: string): Promise<T>
  /** `frappe.desk.form.load.getdoc` → `{doc, docinfo}`; `DoesNotExistError` when the doc is missing. */
  getDocinfo<T = Record<string, unknown>>(doctype: string, name: string): Promise<GetDocResult<T>>
  /** `frappe.desk.form.load.getdoctype` → the meta (first entry of `docs`). */
  getDoctype<T = Record<string, unknown>>(doctype: string): Promise<T>
  insert<T = Record<string, unknown>>(doc: Record<string, unknown> & { doctype: string }): Promise<T>
  /** `frappe.client.set_value` with `fieldname` as a dict (never `value`); returns the whole doc. */
  setValue<T = Record<string, unknown>>(doctype: string, name: string, values: Record<string, unknown>): Promise<T>
  /** `frappe.client.save` — needs the current `modified` on the doc. */
  save<T = Record<string, unknown>>(doc: Record<string, unknown> & { doctype: string; name: string }): Promise<T>
  deleteDoc(doctype: string, name: string): Promise<void>
  getCount(doctype: string, filters?: Filters): Promise<number>
  hasPermission(doctype: string, docname: string, permType: 'read' | 'write' | 'create' | 'delete' | 'submit' | 'cancel' | 'amend' | 'share' | 'report' | 'export' | 'import' | 'print' | 'email' | 'select'): Promise<boolean>
  uploadFile<T = Record<string, unknown>>(file: File | Blob, args: UploadArgs): Promise<T>
  login(usr: string, pwd: string): Promise<LoginResult>
  logout(): Promise<void>
  /** `frappe.auth.get_logged_user` → email (`Guest` when signed out; throws on an expired session). */
  getLoggedUser(opts?: CallOptions): Promise<string>
  setCsrfToken(token: string | null): void
  getCsrfToken(): string | null
}

export interface CallOptions {
  /** Do not notify `onSessionExpired` listeners for this request (session probes). */
  silentAuth?: boolean
  /** Per-request timeout override (ms). */
  timeout?: number
  signal?: AbortSignal
}

export interface FrappeClientOptions {
  baseURL?: string
  timeout?: number
  /** Inject a prepared axios instance (tests). */
  axios?: AxiosInstance
  csrfToken?: string | null
}

// ---------------------------------------------------------------------------
// Session-expired hook
// ---------------------------------------------------------------------------

type SessionExpiredListener = (error: FrappeError) => void
const sessionExpiredListeners = new Set<SessionExpiredListener>()

/** Subscribe to "the server says we are signed out" (401 or `session_expired`). Returns the unsubscribe function. */
export function onSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener)
  return () => {
    sessionExpiredListeners.delete(listener)
  }
}

export function notifySessionExpired(error: FrappeError): void {
  for (const l of sessionExpiredListeners) {
    try {
      l(error)
    } catch {
      /* listeners must not break the request pipeline */
    }
  }
}

// ---------------------------------------------------------------------------
// Date helpers (strings in / strings out; never timezone-convert)
// ---------------------------------------------------------------------------

const DATE_ONLY_RE = /^(\d{4}-\d{2}-\d{2})/
const DATETIME_RE = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/

/** ERPNext Date (`YYYY-MM-DD`); also trims a Datetime down to its date. `null` when empty. */
export function wireDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const m = DATE_ONLY_RE.exec(value.trim())
  return m ? m[1]! : null
}

/** ERPNext Datetime normalised to `YYYY-MM-DD HH:mm:ss` (microseconds and `T` separators dropped). `null` when empty. */
export function wireDatetime(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  const m = DATETIME_RE.exec(v)
  if (m) return `${m[1]} ${m[2]}:${m[3]}:${m[4] ?? '00'}`
  const d = DATE_ONLY_RE.exec(v)
  return d ? `${d[1]} 00:00:00` : null
}

/** Datetime value for the wire: a bare date becomes `YYYY-MM-DD 00:00:00`. */
export function toWireDatetime(value: string | null | undefined): string | null {
  if (!value) return null
  return wireDatetime(value) ?? value
}

export function wireNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    return Number.isFinite(n) ? n : fallback
  }
  return fallback
}

export function wireBool(value: unknown): boolean {
  return value === 1 || value === true || value === '1' || value === 'true'
}

export function wireString(value: unknown): string | null {
  if (value === undefined || value === null) return null
  const s = String(value)
  return s === '' ? null : s
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

const JSON_HEADERS = { 'Content-Type': 'application/json' }

function isLoginUrl(url: string | undefined): boolean {
  return !!url && /\/api\/method\/login$/.test(url)
}

export function createFrappeClient(options: FrappeClientOptions = {}): FrappeClient {
  const http: AxiosInstance =
    options.axios ??
    axios.create({
      baseURL: options.baseURL ?? '/',
      withCredentials: true,
      timeout: options.timeout ?? 60_000,
      headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      // Frappe always answers JSON for /api; keep raw text for HTML error pages (413, 502…).
      validateStatus: () => true,
    })

  let csrfToken: string | null = options.csrfToken ?? null

  async function send<T>(config: AxiosRequestConfig, opts: CallOptions = {}): Promise<T> {
    const headers: Record<string, string> = { ...(config.headers as Record<string, string> | undefined) }
    if (csrfToken) headers['X-Frappe-CSRF-Token'] = csrfToken
    let res: AxiosResponse
    try {
      res = await http.request({
        ...config,
        headers,
        timeout: opts.timeout ?? config.timeout,
        signal: opts.signal,
        validateStatus: () => true,
      })
    } catch (e) {
      // axios only throws here for network failures / aborts / timeouts
      const err = networkError(e, isAbort(e) ? 'Request cancelled' : isTimeout(e) ? 'The server took too long to answer' : undefined)
      throw err
    }
    const status = res.status
    const body: unknown = res.data
    const bodyExcType = isFrappeErrorBody(body) && typeof body.exc_type === 'string' ? body.exc_type : null
    const failed = status >= 400 || !!bodyExcType || (isFrappeErrorBody(body) && (body.session_expired === 1 || body.session_expired === true))
    if (!failed) return body as T

    const error = parseFrappeError({ status, body, isLogin: isLoginUrl(config.url) })
    if (error.status === 400 && error.excType === 'CSRFTokenError') csrfToken = null
    if (error.sessionExpired && !opts.silentAuth) notifySessionExpired(error)
    throw error
  }

  function methodUrl(method: string): string {
    return `/api/method/${method}`
  }

  async function callRaw<T>(method: string, args: Record<string, unknown> = {}, opts?: CallOptions): Promise<T> {
    return send<T>({ method: 'POST', url: methodUrl(method), data: args, headers: JSON_HEADERS }, opts)
  }

  async function call<T>(method: string, args: Record<string, unknown> = {}, opts?: CallOptions): Promise<T> {
    const body = await callRaw<{ message?: T }>(method, args, opts)
    return (body && typeof body === 'object' ? (body as { message?: T }).message : undefined) as T
  }

  function buildListArgs(doctype: string, args: GetListArgs): Record<string, unknown> {
    const out: Record<string, unknown> = {
      doctype,
      fields: args.fields ?? ['name'],
      limit_page_length: args.limitPageLength ?? 0,
    }
    if (args.filters !== undefined) out.filters = args.filters
    if (args.orFilters !== undefined && args.orFilters.length > 0) out.or_filters = args.orFilters
    if (args.orderBy) out.order_by = args.orderBy
    if (args.groupBy) out.group_by = args.groupBy
    if (args.limitStart !== undefined && args.limitStart !== null) out.limit_start = args.limitStart
    if (args.parent) out.parent = args.parent
    return out
  }

  const client: FrappeClient = {
    call,
    callRaw,

    async getResource<T>(doctype: string, name: string): Promise<T> {
      const body = await send<{ data: T }>({ method: 'GET', url: `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}` })
      return body.data
    },

    async getList<T>(doctype: string, args: GetListArgs = {}): Promise<T[]> {
      const rows = await call<T[] | null>('frappe.client.get_list', buildListArgs(doctype, args))
      return Array.isArray(rows) ? rows : []
    },

    async getDoc<T>(doctype: string, name: string): Promise<T> {
      return call<T>('frappe.client.get', { doctype, name })
    },

    async getDocinfo<T>(doctype: string, name: string): Promise<GetDocResult<T>> {
      const body = await callRaw<{ docs?: T[]; docinfo?: DocinfoWire; message?: unknown }>('frappe.desk.form.load.getdoc', { doctype, name })
      const doc = body.docs?.[0]
      if (!doc) {
        // v16 answers HTTP 200 with `message: []` when the document does not exist
        throw parseFrappeError({ status: 404, body: { exc_type: 'DoesNotExistError' }, message: `${doctype} ${name} not found` })
      }
      return { doc, docinfo: body.docinfo ?? {} }
    },

    async getDoctype<T>(doctype: string): Promise<T> {
      const body = await callRaw<{ docs?: T[] }>('frappe.desk.form.load.getdoctype', { doctype })
      const meta = body.docs?.[0]
      if (!meta) throw parseFrappeError({ status: 404, body: { exc_type: 'DoesNotExistError' }, message: `DocType ${doctype} not found` })
      return meta
    },

    async insert<T>(doc: Record<string, unknown> & { doctype: string }): Promise<T> {
      return call<T>('frappe.client.insert', { doc })
    },

    async setValue<T>(doctype: string, name: string, values: Record<string, unknown>): Promise<T> {
      // `fieldname` is always the dict; `value` is never sent (a falsy value would be treated as the payload)
      return call<T>('frappe.client.set_value', { doctype, name, fieldname: values })
    },

    async save<T>(doc: Record<string, unknown> & { doctype: string; name: string }): Promise<T> {
      return call<T>('frappe.client.save', { doc })
    },

    async deleteDoc(doctype: string, name: string): Promise<void> {
      await callRaw('frappe.client.delete', { doctype, name })
    },

    async getCount(doctype: string, filters?: Filters): Promise<number> {
      const args: Record<string, unknown> = { doctype }
      if (filters !== undefined) args.filters = filters
      const n = await call<number | string | null>('frappe.client.get_count', args)
      return wireNumber(n, 0)
    },

    async hasPermission(doctype, docname, permType): Promise<boolean> {
      const r = await call<PermissionResult | boolean | null>('frappe.client.has_permission', { doctype, docname, perm_type: permType })
      if (typeof r === 'boolean') return r
      return !!(r && typeof r === 'object' && wireBool((r as PermissionResult).has_permission))
    },

    async uploadFile<T>(file: File | Blob, args: UploadArgs): Promise<T> {
      const form = new FormData()
      const name = args.fileName ?? (file instanceof File ? file.name : 'upload')
      form.append('file', file, name)
      form.append('doctype', args.doctype)
      form.append('docname', args.docname)
      form.append('is_private', args.isPrivate === false ? '0' : '1')
      if (args.fieldname) form.append('fieldname', args.fieldname)
      form.append('folder', args.folder ?? 'Home/Attachments')
      const body = await send<{ message: T }>({ method: 'POST', url: '/api/method/upload_file', data: form, timeout: 5 * 60_000 })
      return body.message
    },

    async login(usr: string, pwd: string): Promise<LoginResult> {
      const params = new URLSearchParams()
      params.set('usr', usr)
      params.set('pwd', pwd)
      const body = await send<LoginResult>(
        { method: 'POST', url: '/api/method/login', data: params.toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } },
        { silentAuth: true },
      )
      return body
    },

    async logout(): Promise<void> {
      await send({ method: 'POST', url: '/api/method/logout', data: {}, headers: JSON_HEADERS }, { silentAuth: true })
      csrfToken = null
    },

    async getLoggedUser(opts?: CallOptions): Promise<string> {
      const user = await call<string>('frappe.auth.get_logged_user', {}, opts)
      return typeof user === 'string' && user ? user : 'Guest'
    },

    setCsrfToken(token) {
      csrfToken = token
    },

    getCsrfToken() {
      return csrfToken
    },
  }

  return client
}

function isAbort(e: unknown): boolean {
  return typeof e === 'object' && e !== null && ((e as { code?: string }).code === 'ERR_CANCELED' || (e as { name?: string }).name === 'CanceledError')
}

function isTimeout(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === 'ECONNABORTED'
}

let defaultClient: FrappeClient | null = null

/** The app-wide client (lazy singleton). */
export function getFrappeClient(): FrappeClient {
  if (!defaultClient) defaultClient = createFrappeClient()
  return defaultClient
}

/** Test hook. */
export function __setFrappeClient(client: FrappeClient | null): void {
  defaultClient = client
}
