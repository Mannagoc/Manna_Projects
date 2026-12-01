/**
 * Frappe v1 error envelope → `AdapterError` (ARCHITECTURE §14 items 15–17,
 * docs/reference/frappe-api-core.md §7).
 *
 *  - signed-out detection: `status === 401 || body.session_expired === 1`
 *    (the live 16.31 site answers an expired sid with **403** + `session_expired`)
 *  - message: `_server_messages` (JSON string of JSON strings → `.message`),
 *    else `_error_message`, else the tail of `exception`, else `message`,
 *    else the HTTP status text — HTML stripped
 *  - `code` = `exc_type`
 */
import { AdapterError, type AdapterErrorCode } from '../adapter'

export interface FrappeErrorBody {
  exc_type?: string
  exception?: string
  exc?: string
  _server_messages?: string
  _error_message?: string
  message?: unknown
  session_expired?: number | boolean
  [key: string]: unknown
}

export interface ServerMessage {
  message: string
  title?: string
  indicator?: string
  raise_exception?: number | boolean
  alert?: number | boolean
}

export interface FrappeErrorOptions {
  status?: number
  body?: unknown
  /** The request was `/api/method/login` (a 401 there means bad credentials, not an expired session). */
  isLogin?: boolean
  cause?: unknown
  /** Override the parsed message (e.g. network failures). */
  message?: string
  code?: AdapterErrorCode
}

/** `AdapterError` with the Frappe specifics the session store and the UI need. */
export class FrappeError extends AdapterError {
  /** `status === 401 || body.session_expired` (login failures excluded). */
  sessionExpired: boolean
  /** Raw `exc_type`. */
  excType: string | null
  /** Title of the first server message, when any. */
  title: string | null
  /** Parsed `_server_messages` entries (HTML stripped). */
  messages: ServerMessage[]
  /** The raw response body (object or text). */
  body: unknown

  constructor(message: string, opts: FrappeErrorOptions & { sessionExpired: boolean; excType: string | null; title: string | null; messages: ServerMessage[]; serverMessages: string[] }) {
    super(message, { status: opts.status, code: opts.code, serverMessages: opts.serverMessages, cause: opts.cause })
    this.name = 'AdapterError'
    this.sessionExpired = opts.sessionExpired
    this.excType = opts.excType
    this.title = opts.title
    this.messages = opts.messages
    this.body = opts.body
  }

  override get isAuth(): boolean {
    return this.sessionExpired || super.isAuth
  }
}

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad request',
  401: 'Not signed in',
  403: 'Not permitted',
  404: 'Not found',
  409: 'Already exists',
  413: 'File too large',
  415: 'Unsupported file type',
  417: 'Validation failed',
  429: 'Too many requests',
  500: 'Server error',
  502: 'Bad gateway',
  503: 'Service unavailable',
  504: 'Gateway timeout',
}

/** Strip tags, decode common entities, collapse whitespace. */
export function stripHtml(html: string | null | undefined): string {
  if (!html) return ''
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|summary|details|h[1-6]|tr)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/** `_server_messages` is a JSON string of a list of JSON strings. Tolerates every malformed variant. */
export function parseServerMessages(raw: unknown): ServerMessage[] {
  if (raw === undefined || raw === null || raw === '') return []
  let list: unknown
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw)
    } catch {
      return [{ message: stripHtml(raw) }]
    }
  } else {
    list = raw
  }
  if (!Array.isArray(list)) list = [list]
  const out: ServerMessage[] = []
  for (const item of list as unknown[]) {
    let entry: unknown = item
    if (typeof item === 'string') {
      try {
        entry = JSON.parse(item)
      } catch {
        entry = { message: item }
      }
    }
    if (entry && typeof entry === 'object') {
      const e = entry as Record<string, unknown>
      const message = stripHtml(typeof e.message === 'string' ? e.message : String(e.message ?? ''))
      if (!message) continue
      out.push({
        message,
        title: typeof e.title === 'string' ? stripHtml(e.title) : undefined,
        indicator: typeof e.indicator === 'string' ? e.indicator : undefined,
        raise_exception: e.raise_exception as number | boolean | undefined,
        alert: e.alert as number | boolean | undefined,
      })
    } else if (typeof entry === 'string' && entry.trim()) {
      out.push({ message: stripHtml(entry) })
    }
  }
  return out
}

/** Tail of `frappe.exceptions.ValidationError: Subject is required` → `Subject is required`. */
export function exceptionTail(exception: unknown): string {
  if (typeof exception !== 'string') return ''
  const line = exception.trim().split('\n').pop() ?? ''
  const idx = line.indexOf(': ')
  const tail = idx >= 0 ? line.slice(idx + 2) : line
  return stripHtml(tail)
}

export function isFrappeErrorBody(body: unknown): body is FrappeErrorBody {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
}

/** Build the normalised error for a failed (or `exc_type`-carrying) response. */
export function parseFrappeError(opts: FrappeErrorOptions): FrappeError {
  const status = opts.status
  const body = isFrappeErrorBody(opts.body) ? opts.body : undefined
  const messages = parseServerMessages(body?._server_messages)
  const excType = body?.exc_type && typeof body.exc_type === 'string' ? body.exc_type : null
  const sessionExpired = body?.session_expired === 1 || body?.session_expired === true || (status === 401 && !opts.isLogin)

  const raised = messages.find((m) => m.raise_exception) ?? messages[messages.length - 1]
  let message = opts.message ?? ''
  if (!message && typeof body?._error_message === 'string') message = stripHtml(body._error_message)
  if (!message) message = raised?.message ?? ''
  if (!message) message = exceptionTail(body?.exception)
  if (!message && typeof body?.message === 'string') message = stripHtml(body.message)
  if (!message && typeof opts.body === 'string' && opts.body.trim() && !opts.body.trim().startsWith('<')) message = stripHtml(opts.body).slice(0, 200)
  if (!message && status === 400 && excType === 'CSRFTokenError') message = 'Your session needs a fresh sign-in (invalid request token)'
  if (!message && sessionExpired) message = 'Your session has expired. Please sign in again.'
  if (!message && status) message = STATUS_TEXT[status] ?? `Request failed (${status})`
  if (!message) message = 'Request failed'
  if (status === 400 && excType === 'CSRFTokenError' && !/sign in/i.test(message)) message = `${message}. Please sign in again.`

  let code: AdapterErrorCode | undefined = opts.code ?? excType ?? undefined
  if (!code && sessionExpired) code = 'SessionExpired'
  if (!code && status === 401) code = 'AuthenticationError'
  if (!code && status === 403) code = 'PermissionError'
  if (!code && status === 404) code = 'DoesNotExistError'
  if (!code && status === 417) code = 'ValidationError'

  return new FrappeError(message, {
    status,
    code,
    body: opts.body,
    cause: opts.cause,
    sessionExpired,
    excType,
    title: raised?.title ?? messages[0]?.title ?? null,
    messages,
    serverMessages: messages.map((m) => m.message),
  })
}

export function networkError(cause: unknown, message = 'Cannot reach the server. Check your connection.'): FrappeError {
  return new FrappeError(message, {
    code: 'NetworkError',
    cause,
    sessionExpired: false,
    excType: null,
    title: null,
    messages: [],
    serverMessages: [],
  })
}
