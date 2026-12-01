import type { SessionUser } from '@/domain/types'
import { AdapterError } from '../../adapter'
import { orderedUpdates } from '../admin'
import { createErpnextAdapter } from '../index'
import { createFakeClient } from './fakeClient'

const ADMIN: SessionUser = {
  name: 'mail@mannarubber.com',
  full_name: 'Eldhose Alias',
  user_image: null,
  enabled: true,
  roles: ['System Manager', 'Projects Manager'],
  canEdit: true,
  isAdmin: true,
  employee: null,
  mode: 'erpnext',
}

const PM = 'frappe.core.page.permission_manager.permission_manager'

describe('permission plan ordering (ARCHITECTURE §14 item 30)', () => {
  it('revokes dependants before their dependencies and grants dependencies first', () => {
    expect(orderedUpdates({ write: false, submit: false, cancel: false, create: false })).toEqual([
      { ptype: 'cancel', value: '0' },
      { ptype: 'submit', value: '0' },
      { ptype: 'create', value: '0' },
      { ptype: 'write', value: '0' },
    ])
    expect(orderedUpdates({ amend: true, write: true, submit: true, cancel: true, import: true, create: true })).toEqual([
      { ptype: 'write', value: '1' },
      { ptype: 'create', value: '1' },
      { ptype: 'submit', value: '1' },
      { ptype: 'cancel', value: '1' },
      { ptype: 'amend', value: '1' },
      { ptype: 'import', value: '1' },
    ])
    // revokes always run before grants within one step
    expect(orderedUpdates({ if_owner: true, report: false })).toEqual([
      { ptype: 'report', value: '0' },
      { ptype: 'if_owner', value: '1' },
    ])
  })

  it('applyPermissionPlan calls add then update per flag, records failures per step and continues', async () => {
    const client = createFakeClient({
      call: (method, args) => {
        if (method === `${PM}.update` && args.role === 'Broken') throw new AdapterError('Not permitted', { status: 403, code: 'PermissionError' })
        return null
      },
    })
    const adapter = createErpnextAdapter({ client, storage: null })
    adapter.context.setSession(ADMIN)
    const result = await adapter.admin.applyPermissionPlan({
      steps: [
        { id: 'task-pm', doctype: 'Task', role: 'Projects Manager', permlevel: 0, action: 'add', changes: { write: true, create: true, delete: true, report: true, share: true, print: true, email: true, export: true }, description: '' },
        { id: 'task-user', doctype: 'Task', role: 'Projects User', permlevel: 0, action: 'update', changes: { write: false, create: false, delete: false }, description: '' },
        { id: 'broken', doctype: 'Task', role: 'Broken', permlevel: 0, action: 'update', changes: { write: true }, description: '' },
        { id: 'todo-pm', doctype: 'ToDo', role: 'Projects Manager', permlevel: 0, action: 'add', changes: {}, description: '' },
        { id: 'rm', doctype: 'Project', role: 'Projects User', permlevel: 1, action: 'remove', changes: {}, description: '' },
      ],
    })
    expect(result.applied).toEqual(['task-pm', 'task-user', 'todo-pm', 'rm'])
    expect(result.failed).toEqual([{ id: 'broken', error: 'Not permitted' }])

    const calls = client.callsOf('call').map((c) => [c.method, c.args])
    expect(calls[0]).toEqual([`${PM}.add`, { parent: 'Task', role: 'Projects Manager', permlevel: 0 }])
    expect(calls[1]).toEqual([`${PM}.update`, { doctype: 'Task', role: 'Projects Manager', permlevel: 0, ptype: 'write', value: '1' }])
    // Projects User: delete, create, write revoked in that order
    const userUpdates = calls.filter(([, a]) => (a as { role?: string }).role === 'Projects User' && (a as { permlevel?: number }).permlevel === 0).map(([, a]) => (a as { ptype: string }).ptype)
    expect(userUpdates).toEqual(['delete', 'create', 'write'])
    expect(calls.find(([m, a]) => m === `${PM}.add` && (a as { parent?: string }).parent === 'ToDo')).toBeTruthy()
    expect(calls[calls.length - 1]).toEqual([`${PM}.remove`, { doctype: 'Project', role: 'Projects User', permlevel: 1 }])
  })

  it('ensureTrackChanges inserts a Property Setter only where it is missing', async () => {
    const client = createFakeClient({
      getList: (doctype, args) => {
        const filters = (args.filters ?? []) as Array<[string, string, string]>
        if (doctype === 'Property Setter' && filters.some((f) => f[0] === 'doc_type' && f[2] === 'Task')) return [{ name: 'Task-main-track_changes', value: '1', property_type: 'Check' }]
        return []
      },
    })
    const adapter = createErpnextAdapter({ client, storage: null })
    adapter.context.setSession(ADMIN)
    await adapter.admin.ensureTrackChanges()
    const inserts = client.callsOf('insert')
    expect(inserts).toHaveLength(1)
    expect(inserts[0]!.args).toEqual({ doctype: 'Property Setter', doctype_or_field: 'DocType', doc_type: 'Project', property: 'track_changes', property_type: 'Check', value: '1' })
  })

  it('setUserPermission only ever touches allow = Project rows', async () => {
    const client = createFakeClient({
      getList: (doctype) => (doctype === 'User Permission' ? [{ name: 'up1', user: 'it@mannarubber.com', allow: 'Project', for_value: 'PROJ-0001' }] : []),
    })
    const adapter = createErpnextAdapter({ client, storage: null })
    adapter.context.setSession(ADMIN)
    await adapter.admin.setUserPermission('it@mannarubber.com', 'PROJ-0001', true)
    expect(client.callsOf('insert')).toHaveLength(0)
    await adapter.admin.setUserPermission('it@mannarubber.com', 'PROJ-0001', false)
    expect(client.callsOf('delete')).toEqual([{ kind: 'delete', doctype: 'User Permission', name: 'up1' }])
    const filters = client.callsOf('getList')[0]!.args as { filters: unknown[] }
    expect(filters.filters).toContainEqual(['allow', '=', 'Project'])
    client.handlers.getList = () => []
    await adapter.admin.setUserPermission('it@mannarubber.com', 'PROJ-0002', true)
    expect(client.callsOf('insert')[0]!.args).toEqual({ doctype: 'User Permission', user: 'it@mannarubber.com', allow: 'Project', for_value: 'PROJ-0002', apply_to_all_doctypes: 1, is_default: 0 })
  })
})
