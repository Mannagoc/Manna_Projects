import { AdapterError, isAdapterError } from '../../adapter'
import { createFrappeClient, onSessionExpired, wireDate, wireDatetime } from '../client'
import { FrappeError, parseFrappeError, parseServerMessages } from '../errors'

const { request } = vi.hoisted(() => ({ request: vi.fn() }))

vi.mock('axios', () => ({
  default: { create: vi.fn(() => ({ request })) },
}))

function respond(status: number, data: unknown) {
  request.mockResolvedValueOnce({ status, data, headers: {}, statusText: '' })
}

function lastRequest() {
  const call = request.mock.calls[request.mock.calls.length - 1]
  return call?.[0] as { method: string; url: string; data?: unknown; headers?: Record<string, string> }
}

/** Server message as Frappe encodes it: JSON string of a list of JSON strings. */
function serverMessages(...msgs: Array<Record<string, unknown>>): string {
  return JSON.stringify(msgs.map((m) => JSON.stringify(m)))
}

async function expectError(p: Promise<unknown>): Promise<FrappeError> {
  try {
    await p
  } catch (e) {
    expect(e).toBeInstanceOf(FrappeError)
    expect(e).toBeInstanceOf(AdapterError)
    expect(isAdapterError(e)).toBe(true)
    return e as FrappeError
  }
  throw new Error('expected the call to throw')
}

beforeEach(() => {
  request.mockReset()
})

describe('error normalisation (frappe-api-core §7)', () => {
  it('417 with _server_messages → ValidationError with the server sentence (HTML stripped)', async () => {
    const client = createFrappeClient()
    respond(417, {
      exc_type: 'ValidationError',
      exception: 'frappe.exceptions.ValidationError: Subject is required',
      exc: '["Traceback..."]',
      _server_messages: serverMessages({ message: '<b>Subject</b> is required', title: 'Message', indicator: 'red', raise_exception: 1 }),
    })
    const e = await expectError(client.setValue('Task', 'TASK-1', { subject: '' }))
    expect(e.status).toBe(417)
    expect(e.code).toBe('ValidationError')
    expect(e.message).toBe('Subject is required')
    expect(e.serverMessages).toEqual(['Subject is required'])
    expect(e.title).toBe('Message')
    expect(e.isValidation).toBe(true)
    expect(e.sessionExpired).toBe(false)
  })

  it('403 with session_expired (the 16.31 shape) → sessionExpired, isAuth, listener notified', async () => {
    const client = createFrappeClient()
    const listener = vi.fn()
    const off = onSessionExpired(listener)
    respond(403, {
      exc_type: 'PermissionError',
      session_expired: 1,
      _server_messages: serverMessages({
        message: '<details><summary>You are not permitted to access this resource. Login to access</summary>Function frappe.client.get_list is not whitelisted.</details>',
        title: 'Method Not Allowed',
      }),
    })
    const e = await expectError(client.getList('Task'))
    off()
    expect(e.status).toBe(403)
    expect(e.sessionExpired).toBe(true)
    expect(e.isAuth).toBe(true)
    expect(e.code).toBe('PermissionError')
    expect(e.message).toContain('You are not permitted to access this resource')
    expect(e.message).not.toContain('<')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0]?.[0]).toBe(e)
  })

  it('401 SessionExpired (≥16.50 shape, no messages) → sessionExpired with a readable message', async () => {
    const client = createFrappeClient()
    respond(401, { exc_type: 'SessionExpired', session_expired: 1 })
    const e = await expectError(client.getList('Task'))
    expect(e.status).toBe(401)
    expect(e.sessionExpired).toBe(true)
    expect(e.code).toBe('SessionExpired')
    expect(e.message).toMatch(/session has expired/i)
  })

  it('400 CSRFTokenError → code CSRFTokenError, asks to sign in again, token cleared', async () => {
    const client = createFrappeClient({ csrfToken: 'abc' })
    respond(400, { exc_type: 'CSRFTokenError', _server_messages: serverMessages({ message: 'Invalid Request', title: 'Message', indicator: 'red', raise_exception: 1 }) })
    const e = await expectError(client.call('frappe.client.insert', { doc: {} }))
    expect(e.status).toBe(400)
    expect(e.code).toBe('CSRFTokenError')
    expect(e.message).toMatch(/Invalid Request/)
    expect(e.message).toMatch(/sign in again/i)
    expect(e.sessionExpired).toBe(false)
    expect(client.getCsrfToken()).toBeNull()
  })

  it('409 DuplicateEntryError → message from the exception tail', async () => {
    const client = createFrappeClient()
    respond(409, { exc_type: 'DuplicateEntryError', exception: "frappe.exceptions.DuplicateEntryError: ('Project Type', 'IT', IntegrityError(1062, \"Duplicate entry 'IT' for key 'PRIMARY'\"))" })
    const e = await expectError(client.insert({ doctype: 'Project Type', project_type: 'IT' }))
    expect(e.status).toBe(409)
    expect(e.code).toBe('DuplicateEntryError')
    expect(e.message).toContain('Duplicate entry')
  })

  it('403 with _error_message → that text wins over the exception', async () => {
    const client = createFrappeClient()
    respond(403, { exc_type: 'PermissionError', _error_message: 'No permission for Task TASK-1', exception: 'frappe.exceptions.PermissionError' })
    const e = await expectError(client.getDoc('Task', 'TASK-1'))
    expect(e.message).toBe('No permission for Task TASK-1')
    expect(e.isPermission).toBe(true)
    expect(e.sessionExpired).toBe(false)
  })

  it('417 FrappeTypeError without _server_messages → exception tail', async () => {
    const client = createFrappeClient()
    respond(417, {
      exc_type: 'FrappeTypeError',
      exception: "frappe.exceptions.FrappeTypeError: Argument 'limit_page_length' in 'frappe.client.get_list' should be of type 'int | str' but got 'NoneType' instead.",
    })
    const e = await expectError(client.getList('Task'))
    expect(e.code).toBe('FrappeTypeError')
    expect(e.message).toContain("Argument 'limit_page_length'")
  })

  it('login 401 → AuthenticationError with the login message, NOT a session expiry', async () => {
    const client = createFrappeClient()
    const listener = vi.fn()
    const off = onSessionExpired(listener)
    respond(401, { message: 'Invalid login credentials', exc_type: 'AuthenticationError', exc: '[]' })
    const e = await expectError(client.login('x@y.com', 'nope'))
    off()
    expect(e.status).toBe(401)
    expect(e.code).toBe('AuthenticationError')
    expect(e.message).toBe('Invalid login credentials')
    expect(e.sessionExpired).toBe(false)
    expect(listener).not.toHaveBeenCalled()
  })

  it('non-JSON body (werkzeug 413) → status text', async () => {
    const client = createFrappeClient()
    respond(413, '<html><title>413 Request Entity Too Large</title></html>')
    const e = await expectError(client.getList('Task'))
    expect(e.status).toBe(413)
    expect(e.message).toBe('File too large')
  })

  it('network failure → NetworkError without status', async () => {
    const client = createFrappeClient()
    request.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }))
    const e = await expectError(client.getList('Task'))
    expect(e.code).toBe('NetworkError')
    expect(e.status).toBeUndefined()
  })

  it('a 2xx body carrying exc_type is still an error', async () => {
    const client = createFrappeClient()
    respond(200, { exc_type: 'ValidationError', _server_messages: serverMessages({ message: 'Nope', raise_exception: 1 }) })
    const e = await expectError(client.call('x.y'))
    expect(e.message).toBe('Nope')
  })

  it('parseServerMessages tolerates malformed input', () => {
    expect(parseServerMessages(undefined)).toEqual([])
    expect(parseServerMessages('not json')).toEqual([{ message: 'not json' }])
    expect(parseServerMessages('["plain string"]')).toEqual([{ message: 'plain string' }])
    expect(parseFrappeError({ status: 500, body: null }).message).toBe('Server error')
  })
})

describe('request shapes (ARCHITECTURE §14 items 10–13)', () => {
  it('set_value always sends fieldname as a dict and never a value key', async () => {
    const client = createFrappeClient()
    respond(200, { message: { name: 'TASK-1', status: 'Working' } })
    const doc = await client.setValue<{ name: string }>('Task', 'TASK-1', { status: 'Working', progress: 0 })
    expect(doc.name).toBe('TASK-1')
    const req = lastRequest()
    expect(req.method).toBe('POST')
    expect(req.url).toBe('/api/method/frappe.client.set_value')
    expect(req.headers?.['Content-Type']).toBe('application/json')
    expect(req.data).toEqual({ doctype: 'Task', name: 'TASK-1', fieldname: { status: 'Working', progress: 0 } })
    expect(req.data).not.toHaveProperty('value')
  })

  it('get_list is a POST with explicit fields, limit_page_length 0 by default and no nulls', async () => {
    const client = createFrappeClient()
    respond(200, { message: [{ name: 'TASK-1' }] })
    const rows = await client.getList('Task', {
      fields: ['name', 'subject', '_assign'],
      filters: [['_assign', 'like', '%me@x.com%']],
      orderBy: 'modified desc',
    })
    expect(rows).toEqual([{ name: 'TASK-1' }])
    const req = lastRequest()
    expect(req.method).toBe('POST')
    expect(req.url).toBe('/api/method/frappe.client.get_list')
    expect(req.data).toEqual({
      doctype: 'Task',
      fields: ['name', 'subject', '_assign'],
      filters: [['_assign', 'like', '%me@x.com%']],
      order_by: 'modified desc',
      limit_page_length: 0,
    })
    for (const v of Object.values(req.data as Record<string, unknown>)) expect(v).not.toBeNull()
  })

  it('get_list passes parent for child doctypes and an explicit page length', async () => {
    const client = createFrappeClient()
    respond(200, { message: [] })
    await client.getList('Timesheet Detail', { parent: 'Timesheet', fields: ['name'], limitPageLength: 5, limitStart: 10 })
    expect(lastRequest().data).toMatchObject({ doctype: 'Timesheet Detail', parent: 'Timesheet', limit_page_length: 5, limit_start: 10 })
  })

  it('getDocinfo returns doc + docinfo and maps the "message: []" miss to DoesNotExistError', async () => {
    const client = createFrappeClient()
    respond(200, { docs: [{ name: 'TASK-1', subject: 'A' }], docinfo: { comments: [], permissions: { read: 1 } } })
    const r = await client.getDocinfo<{ name: string }>('Task', 'TASK-1')
    expect(r.doc.name).toBe('TASK-1')
    expect(r.docinfo.permissions).toEqual({ read: 1 })
    expect(lastRequest().url).toBe('/api/method/frappe.desk.form.load.getdoc')

    respond(200, { message: [] })
    const e = await expectError(client.getDocinfo('Task', 'MISSING'))
    expect(e.status).toBe(404)
    expect(e.code).toBe('DoesNotExistError')
    expect(e.isNotFound).toBe(true)
  })

  it('login posts form-urlencoded usr/pwd; logout posts; get_logged_user returns the email', async () => {
    const client = createFrappeClient()
    respond(200, { message: 'Logged In', full_name: 'Melvin Mathew', home_page: '/desk' })
    const res = await client.login('melvin@x.com', 'p@ss&word')
    expect(res.full_name).toBe('Melvin Mathew')
    const req = lastRequest()
    expect(req.method).toBe('POST')
    expect(req.url).toBe('/api/method/login')
    expect(req.headers?.['Content-Type']).toBe('application/x-www-form-urlencoded')
    expect(req.data).toBe('usr=melvin%40x.com&pwd=p%40ss%26word')

    respond(200, { message: 'me@x.com' })
    expect(await client.getLoggedUser()).toBe('me@x.com')
    expect(lastRequest().url).toBe('/api/method/frappe.auth.get_logged_user')

    respond(200, { message: 'No App', full_name: 'Guest' })
    await client.logout()
    expect(lastRequest()).toMatchObject({ method: 'POST', url: '/api/method/logout' })
  })

  it('sends X-Frappe-CSRF-Token only when a token is known', async () => {
    const client = createFrappeClient()
    respond(200, { message: 1 })
    await client.getCount('Task')
    expect(lastRequest().headers?.['X-Frappe-CSRF-Token']).toBeUndefined()
    client.setCsrfToken('tok')
    respond(200, { message: 1 })
    await client.getCount('Task')
    expect(lastRequest().headers?.['X-Frappe-CSRF-Token']).toBe('tok')
  })

  it('has_permission sends docname "" for a doctype-level check and unwraps the flag', async () => {
    const client = createFrappeClient()
    respond(200, { message: { has_permission: true } })
    expect(await client.hasPermission('Task', '', 'write')).toBe(true)
    expect(lastRequest().data).toEqual({ doctype: 'Task', docname: '', perm_type: 'write' })
    respond(200, { message: { has_permission: false } })
    expect(await client.hasPermission('Custom DocPerm', '', 'create')).toBe(false)
  })

  it('uploadFile posts multipart to /api/method/upload_file with doctype/docname/is_private', async () => {
    const client = createFrappeClient()
    respond(200, { message: { name: 'f1', file_url: '/private/files/a.pdf', file_name: 'a.pdf', is_private: 1, file_size: 3 } })
    const file = new File(['abc'], 'a.pdf', { type: 'application/pdf' })
    const saved = await client.uploadFile<{ file_url: string }>(file, { doctype: 'Task', docname: 'TASK-1' })
    expect(saved.file_url).toBe('/private/files/a.pdf')
    const req = lastRequest()
    expect(req.url).toBe('/api/method/upload_file')
    const form = req.data as FormData
    expect(form.get('doctype')).toBe('Task')
    expect(form.get('docname')).toBe('TASK-1')
    expect(form.get('is_private')).toBe('1')
    expect(form.get('file')).toBeInstanceOf(File)
  })

  it('getResource GETs /api/resource/<dt>/<name> and unwraps data', async () => {
    const client = createFrappeClient()
    respond(200, { data: { name: 'me@x.com', full_name: 'Me' } })
    const u = await client.getResource<{ full_name: string }>('User', 'me@x.com')
    expect(u.full_name).toBe('Me')
    expect(lastRequest()).toMatchObject({ method: 'GET', url: '/api/resource/User/me%40x.com' })
  })
})

describe('date helpers', () => {
  it('never timezone-converts and strips microseconds', () => {
    expect(wireDate('2026-10-24')).toBe('2026-10-24')
    expect(wireDate('2026-10-24 18:30:00')).toBe('2026-10-24')
    expect(wireDate('')).toBeNull()
    expect(wireDate(null)).toBeNull()
    expect(wireDatetime('2026-10-24 18:30:00.123456')).toBe('2026-10-24 18:30:00')
    expect(wireDatetime('2026-10-24T18:30:00')).toBe('2026-10-24 18:30:00')
    expect(wireDatetime('2026-10-24')).toBe('2026-10-24 00:00:00')
    expect(wireDatetime(undefined)).toBeNull()
  })
})
