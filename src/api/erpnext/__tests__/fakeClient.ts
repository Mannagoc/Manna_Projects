/**
 * In-memory stand-in for `FrappeClient` used by the adapter tests: every call
 * is recorded, and responses are scripted per RPC method / helper.
 */
import type { FrappeClient, GetDocResult, GetListArgs } from '../../frappe/client'

export interface RecordedCall {
  kind: 'call' | 'getList' | 'getDoc' | 'getDocinfo' | 'insert' | 'setValue' | 'save' | 'delete' | 'getCount' | 'hasPermission' | 'getResource' | 'getDoctype' | 'upload' | 'login' | 'logout' | 'getLoggedUser'
  method?: string
  doctype?: string
  name?: string
  args?: unknown
}

export interface FakeHandlers {
  call?: (method: string, args: Record<string, unknown>) => unknown
  getList?: (doctype: string, args: GetListArgs) => unknown[]
  getDoc?: (doctype: string, name: string) => unknown
  getDocinfo?: (doctype: string, name: string) => GetDocResult<unknown>
  insert?: (doc: Record<string, unknown>) => unknown
  setValue?: (doctype: string, name: string, values: Record<string, unknown>) => unknown
  save?: (doc: Record<string, unknown>) => unknown
  getCount?: (doctype: string) => number
  hasPermission?: (doctype: string, docname: string, permType: string) => boolean
  getResource?: (doctype: string, name: string) => unknown
  getDoctype?: (doctype: string) => unknown
  loggedUser?: () => string
}

export interface FakeClient extends FrappeClient {
  calls: RecordedCall[]
  handlers: FakeHandlers
  callsOf(kind: RecordedCall['kind'], method?: string): RecordedCall[]
}

export function createFakeClient(handlers: FakeHandlers = {}): FakeClient {
  const calls: RecordedCall[] = []
  let csrf: string | null = null
  const client: FakeClient = {
    calls,
    handlers,
    callsOf(kind, method) {
      return calls.filter((c) => c.kind === kind && (method === undefined || c.method === method))
    },
    async call(method, args = {}) {
      calls.push({ kind: 'call', method, args })
      return (client.handlers.call?.(method, args) ?? null) as never
    },
    async callRaw(method, args = {}) {
      calls.push({ kind: 'call', method, args })
      return { message: client.handlers.call?.(method, args) ?? null } as never
    },
    async getResource(doctype, name) {
      calls.push({ kind: 'getResource', doctype, name })
      return (client.handlers.getResource?.(doctype, name) ?? {}) as never
    },
    async getList(doctype, args = {}) {
      calls.push({ kind: 'getList', doctype, args })
      return (client.handlers.getList?.(doctype, args) ?? []) as never
    },
    async getDoc(doctype, name) {
      calls.push({ kind: 'getDoc', doctype, name })
      return (client.handlers.getDoc?.(doctype, name) ?? { name }) as never
    },
    async getDocinfo(doctype, name) {
      calls.push({ kind: 'getDocinfo', doctype, name })
      return (client.handlers.getDocinfo?.(doctype, name) ?? { doc: { name }, docinfo: {} }) as never
    },
    async getDoctype(doctype) {
      calls.push({ kind: 'getDoctype', doctype })
      return (client.handlers.getDoctype?.(doctype) ?? { name: doctype }) as never
    },
    async insert(doc) {
      calls.push({ kind: 'insert', doctype: doc.doctype, args: doc })
      return (client.handlers.insert?.(doc) ?? { ...doc, name: `${doc.doctype}-NEW` }) as never
    },
    async setValue(doctype, name, values) {
      calls.push({ kind: 'setValue', doctype, name, args: values })
      return (client.handlers.setValue?.(doctype, name, values) ?? { doctype, name, ...values }) as never
    },
    async save(doc) {
      calls.push({ kind: 'save', doctype: doc.doctype, name: doc.name, args: doc })
      return (client.handlers.save?.(doc) ?? doc) as never
    },
    async deleteDoc(doctype, name) {
      calls.push({ kind: 'delete', doctype, name })
    },
    async getCount(doctype, filters) {
      calls.push({ kind: 'getCount', doctype, args: filters })
      return client.handlers.getCount?.(doctype) ?? 0
    },
    async hasPermission(doctype, docname, permType) {
      calls.push({ kind: 'hasPermission', doctype, name: docname, args: permType })
      return client.handlers.hasPermission?.(doctype, docname, permType) ?? false
    },
    async uploadFile(_file, args) {
      calls.push({ kind: 'upload', doctype: args.doctype, name: args.docname, args })
      return { name: 'FILE-1', file_name: 'a.pdf', file_url: '/private/files/a.pdf', is_private: 1, file_size: 1 } as never
    },
    async login(usr) {
      calls.push({ kind: 'login', name: usr })
      return { message: 'Logged In', full_name: 'Test User' }
    },
    async logout() {
      calls.push({ kind: 'logout' })
    },
    async getLoggedUser() {
      calls.push({ kind: 'getLoggedUser' })
      return client.handlers.loggedUser?.() ?? 'melvinmathew@mannarubber.com'
    },
    setCsrfToken(token) {
      csrf = token
    },
    getCsrfToken() {
      return csrf
    },
  }
  return client
}
