import { AdapterError } from '../../adapter'
import { createErpnextAdapter } from '../index'
import { createFakeClient } from './fakeClient'

function permissionDenied(): never {
  throw new AdapterError('Not permitted', { status: 403, code: 'PermissionError' })
}

function methodMissing(): never {
  throw new AdapterError('Failed to get method for command frappe.core.doctype.user.user.get_current_user_roles', { status: 417, code: 'ValidationError' })
}

describe('auth.login / restore (ARCHITECTURE §14 item 18)', () => {
  it('System Manager: roles from the User doc, canEdit/isAdmin from roles, employee via Employee.user_id', async () => {
    const client = createFakeClient({
      loggedUser: () => 'mail@mannarubber.com',
      getResource: () => ({ name: 'mail@mannarubber.com', full_name: 'Eldhose Alias', user_image: '/files/e.png', enabled: 1, roles: [{ role: 'System Manager' }, { role: 'Projects Manager' }] }),
      call: (method) => {
        if (method === 'frappe.core.doctype.user.user.get_current_user_roles') methodMissing()
        return null
      },
      hasPermission: () => true,
      getList: (doctype) => (doctype === 'Employee' ? [{ name: 'HR-EMP-00007' }] : []),
    })
    const adapter = createErpnextAdapter({ client, storage: null })
    const user = await adapter.auth.login('mail@mannarubber.com', 'secret')
    expect(client.callsOf('login')[0]!.name).toBe('mail@mannarubber.com')
    expect(user).toMatchObject({
      name: 'mail@mannarubber.com',
      full_name: 'Eldhose Alias',
      user_image: '/files/e.png',
      roles: ['System Manager', 'Projects Manager'],
      canEdit: true,
      isAdmin: true,
      employee: 'HR-EMP-00007',
      mode: 'erpnext',
    })
    expect(client.callsOf('getList').find((c) => c.doctype === 'Employee')!.args).toMatchObject({ filters: expect.arrayContaining([['user_id', '=', 'mail@mannarubber.com']]) })
  })

  it('plain member on 16.31: profile 403, roles unavailable → canEdit/isAdmin via has_permission probes', async () => {
    const client = createFakeClient({
      loggedUser: () => 'it@mannarubber.com',
      getResource: () => permissionDenied(),
      getList: (doctype) => {
        if (doctype === 'User') return [{ name: 'it@mannarubber.com', full_name: 'Paul sunny', user_image: null, enabled: 1 }]
        if (doctype === 'Employee') permissionDenied()
        return []
      },
      call: (method) => {
        if (method === 'frappe.core.doctype.user.user.get_current_user_roles') methodMissing()
        return null
      },
      hasPermission: (doctype, _d, perm) => doctype === 'Task' && perm === 'write',
    })
    const adapter = createErpnextAdapter({ client, storage: null })
    const user = await adapter.auth.restore()
    expect(user).toMatchObject({ name: 'it@mannarubber.com', full_name: 'Paul sunny', roles: [], canEdit: true, isAdmin: false, employee: null })
    const probes = client.callsOf('hasPermission').map((c) => [c.doctype, c.name, c.args])
    expect(probes).toContainEqual(['Task', '', 'write'])
    expect(probes).toContainEqual(['Custom DocPerm', '', 'create'])
  })

  it('prefers get_current_user_roles when the site has it', async () => {
    const client = createFakeClient({
      loggedUser: () => 'it@mannarubber.com',
      getResource: () => ({ name: 'it@mannarubber.com', full_name: 'Paul sunny' }),
      call: (method) => (method === 'frappe.core.doctype.user.user.get_current_user_roles' ? ['Projects User', 'All', 'Desk User'] : null),
      hasPermission: () => false,
    })
    const adapter = createErpnextAdapter({ client, storage: null })
    const user = await adapter.auth.restore()
    expect(user?.roles).toEqual(['Projects User', 'All', 'Desk User'])
    expect(user?.canEdit).toBe(false)
    expect(user?.isAdmin).toBe(false)
  })

  it('restore returns null for Guest or an expired session and logout clears the session', async () => {
    const client = createFakeClient({ loggedUser: () => 'Guest' })
    const adapter = createErpnextAdapter({ client, storage: null })
    expect(await adapter.auth.restore()).toBeNull()

    client.handlers.loggedUser = () => {
      throw new AdapterError('Session expired', { status: 403, code: 'PermissionError' })
    }
    expect(await adapter.auth.restore()).toBeNull()
    await expect(adapter.users.me()).rejects.toMatchObject({ status: 401 })

    adapter.context.setSession({ name: 'x@y.com', full_name: 'X', user_image: null, enabled: true, roles: [], canEdit: false, isAdmin: false, employee: null, mode: 'erpnext' })
    await adapter.auth.logout()
    expect(client.callsOf('logout')).toHaveLength(1)
    expect(adapter.context.session).toBeNull()
  })
})

describe('users.list fallback (ARCHITECTURE §14 item 19)', () => {
  it('uses get_list User and falls back to search_link on 403', async () => {
    const client = createFakeClient({
      getList: (doctype) => (doctype === 'User' ? permissionDenied() : []),
      call: (method) => (method === 'frappe.desk.search.search_link' ? [{ value: 'it@mannarubber.com', description: 'Paul sunny' }, { value: 'Administrator', description: 'Administrator' }] : null),
    })
    const adapter = createErpnextAdapter({ client, storage: null })
    adapter.context.setSession({ name: 'x@y.com', full_name: 'X', user_image: null, enabled: true, roles: [], canEdit: false, isAdmin: false, employee: null, mode: 'erpnext' })
    const users = await adapter.users.list()
    expect(users).toEqual([{ name: 'it@mannarubber.com', full_name: 'Paul sunny', user_image: null, enabled: true }])
    const search = client.callsOf('call', 'frappe.desk.search.search_link')[0]!.args as Record<string, unknown>
    expect(search).toMatchObject({ doctype: 'User', txt: '', filters: { user_type: 'System User' } })
    const list = client.callsOf('getList')[0]!.args as Record<string, unknown>
    expect(list).toMatchObject({ fields: ['name', 'full_name', 'user_image', 'enabled'], filters: [['enabled', '=', 1], ['user_type', '=', 'System User']], limitPageLength: 0 })
  })
})
