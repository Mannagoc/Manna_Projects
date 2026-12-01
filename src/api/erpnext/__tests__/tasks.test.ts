import type { SessionUser } from '@/domain/types'
import { parseCompletionComment, parseDueMovedComment } from '@/domain/comments'
import { createErpnextAdapter } from '../index'
import { createFakeClient, type FakeClient } from './fakeClient'

const ME: SessionUser = {
  name: 'melvinmathew@mannarubber.com',
  full_name: 'Melvin Mathew',
  user_image: null,
  enabled: true,
  roles: ['Projects Manager', 'Projects User'],
  canEdit: true,
  isAdmin: false,
  employee: null,
  mode: 'erpnext',
}

const TODAY = '2026-10-19'

function setup(client: FakeClient) {
  const adapter = createErpnextAdapter({ client, storage: null, now: () => new Date(2026, 9, 19, 10, 30, 0) })
  adapter.context.setSession(ME)
  return adapter
}

interface TaskRow {
  name: string
  subject: string
  status: string
  priority: string
  project: string | null
  exp_end_date: string | null
  progress: number
  review_date: string | null
  completed_on: string | null
  completed_by: string | null
  _assign: string
  _user_tags: string
  is_group: number
  company: string | null
  [key: string]: unknown
}

function taskRow(overrides: Partial<TaskRow> = {}): TaskRow {
  return {
    name: 'TASK-2026-00005',
    subject: 'Ship the grinder spec',
    status: 'Working',
    priority: 'High',
    project: 'PROJ-0001',
    exp_end_date: '2026-10-15 00:00:00',
    progress: 40,
    review_date: null,
    completed_on: null,
    completed_by: null,
    _assign: '["it@mannarubber.com","mail@mannarubber.com"]',
    _user_tags: '',
    is_group: 0,
    company: 'Manna Group Headquarters',
    ...overrides,
  }
}

describe('tasks.setStatus (ARCHITECTURE §6 as corrected by §14)', () => {
  it('Completed: writes progress 100, completed_on today, completed_by = first assignee, then the completion comment', async () => {
    const row = taskRow()
    const client = createFakeClient({
      getDocinfo: () => ({ doc: row, docinfo: { user_info: { 'it@mannarubber.com': { fullname: 'Paul sunny' }, 'mail@mannarubber.com': { fullname: 'Eldhose Alias' } } } }),
      setValue: (_dt, name, values) => ({ ...row, name, ...values, _assign: '' }),
      getList: () => [{ ...row, status: 'Completed', _assign: '', completed_on: TODAY, completed_by: 'it@mannarubber.com', progress: 100 }],
      call: (method) => (method === 'frappe.desk.form.utils.add_comment' ? { name: 'c1', content: 'x', owner: ME.name, creation: '2026-10-19 10:30:00' } : null),
    })
    const adapter = setup(client)

    const task = await adapter.tasks.setStatus('TASK-2026-00005', 'Completed')

    const sv = client.callsOf('setValue')
    expect(sv).toHaveLength(1)
    expect(sv[0]).toMatchObject({ doctype: 'Task', name: 'TASK-2026-00005' })
    expect(sv[0]!.args).toEqual({ status: 'Completed', progress: 100, completed_on: TODAY, completed_by: 'it@mannarubber.com' })
    // never touches the timesheet-derived actual dates
    expect(sv[0]!.args).not.toHaveProperty('act_end_date')
    expect(sv[0]!.args).not.toHaveProperty('act_start_date')

    const comment = client.callsOf('call', 'frappe.desk.form.utils.add_comment')
    expect(comment).toHaveLength(1)
    const args = comment[0]!.args as Record<string, string>
    expect(args.reference_doctype).toBe('Task')
    expect(args.reference_name).toBe('TASK-2026-00005')
    expect(args.comment_email).toBe(ME.name)
    expect(args.comment_by).toBe('Melvin Mathew')
    expect(args.content).toContain('✅ Completed by')
    expect(args.content).toContain('data-id="it@mannarubber.com"')
    expect(args.content).toContain('@Paul sunny')
    expect(args.content).toContain('@Eldhose Alias')
    const parsed = parseCompletionComment({ content: args.content! })
    expect(parsed).not.toBeNull()
    expect(parsed!.users).toEqual(['it@mannarubber.com', 'mail@mannarubber.com'])
    expect(parsed!.date).toBe(TODAY)
    expect(parsed!.daysLate).toBe(4) // due 15 Oct, completed 19 Oct

    // the returned task is re-read (ERPNext empties _assign on completion)
    expect(task.status).toBe('Completed')
    expect(task.assignees).toEqual([])
    expect(task.completed_by).toBe('it@mannarubber.com')
  })

  it('Completed with no assignees: completed_by = me, comment names me, "on time" when not late', async () => {
    const row = taskRow({ _assign: '', exp_end_date: '2026-10-25 00:00:00' })
    const client = createFakeClient({
      getDocinfo: () => ({ doc: row, docinfo: {} }),
      getList: () => [{ ...row, status: 'Completed' }],
    })
    const adapter = setup(client)
    await adapter.tasks.setStatus(row.name, 'Completed')
    expect(client.callsOf('setValue')[0]!.args).toMatchObject({ completed_by: ME.name })
    const content = (client.callsOf('call', 'frappe.desk.form.utils.add_comment')[0]!.args as Record<string, string>).content!
    expect(content).toContain('@Melvin Mathew')
    expect(content).toContain('on time')
  })

  it('does not repeat the completion comment when the task was already Completed', async () => {
    const row = taskRow({ status: 'Completed', completed_on: '2026-10-10', completed_by: 'it@mannarubber.com', _assign: '' })
    const client = createFakeClient({ getDocinfo: () => ({ doc: row, docinfo: {} }), getList: () => [row] })
    const adapter = setup(client)
    await adapter.tasks.setStatus(row.name, 'Completed')
    expect(client.callsOf('call', 'frappe.desk.form.utils.add_comment')).toHaveLength(0)
  })

  it('Pending Review sets review_date only when empty; Working touches nothing else', async () => {
    const row = taskRow({ status: 'Open' })
    const client = createFakeClient({ getDocinfo: () => ({ doc: row, docinfo: {} }), getList: () => [row] })
    const adapter = setup(client)
    await adapter.tasks.setStatus(row.name, 'Pending Review')
    expect(client.callsOf('setValue')[0]!.args).toEqual({ status: 'Pending Review', review_date: TODAY })
    await adapter.tasks.setStatus(row.name, 'Working')
    expect(client.callsOf('setValue')[1]!.args).toEqual({ status: 'Working' })
    client.handlers.getDocinfo = () => ({ doc: { ...row, review_date: '2026-10-01' }, docinfo: {} })
    await adapter.tasks.setStatus(row.name, 'Pending Review')
    expect(client.callsOf('setValue')[2]!.args).toEqual({ status: 'Pending Review' })
  })

  it('reopen clears completed_on/completed_by and restores the progress ERPNext resets', async () => {
    const row = taskRow({ status: 'Completed', completed_on: '2026-10-10', completed_by: 'it@mannarubber.com', progress: 100, _assign: '' })
    const client = createFakeClient({
      getDocinfo: () => ({ doc: row, docinfo: {} }),
      setValue: (_dt, name, values) => ({ ...row, name, ...values, progress: values.progress ?? 0 }),
      getList: () => [{ ...row, status: 'Open', completed_on: null, completed_by: null, progress: 100 }],
    })
    const adapter = setup(client)
    await adapter.tasks.setStatus(row.name, 'Open')
    const sv = client.callsOf('setValue')
    expect(sv[0]!.args).toEqual({ status: 'Open', completed_on: null, completed_by: null })
    expect(sv[1]!.args).toEqual({ progress: 100 })
    expect(client.callsOf('call', 'frappe.desk.form.utils.add_comment')).toHaveLength(0)
  })
})

describe('tasks.setDue', () => {
  it('writes exp_end_date, posts the "Due date moved" comment when a due date existed, and refetches', async () => {
    const row = taskRow({ exp_end_date: '2026-10-15 00:00:00' })
    let current = row
    const client = createFakeClient({
      getList: () => [current],
      setValue: (_dt, name, values) => {
        current = { ...current, name, ...values } as TaskRow
        return current
      },
    })
    const adapter = setup(client)
    const task = await adapter.tasks.setDue(row.name, '2026-10-22', 'Supplier delay')
    expect(client.callsOf('setValue')[0]!.args).toEqual({ exp_end_date: '2026-10-22 00:00:00' })
    const content = (client.callsOf('call', 'frappe.desk.form.utils.add_comment')[0]!.args as Record<string, string>).content!
    const parsed = parseDueMovedComment({ content })
    expect(parsed).toEqual({ from: '2026-10-15', to: '2026-10-22', days: 7, by: ME.name, reason: 'Supplier delay' })
    expect(task.exp_end_date).toBe('2026-10-22 00:00:00')
    // refetched after the save (dependants may have been rescheduled)
    expect(client.callsOf('getList', undefined).filter((c) => c.doctype === 'Task')).toHaveLength(2)
  })

  it('posts no comment when the task had no due date before', async () => {
    const row = taskRow({ exp_end_date: null })
    const client = createFakeClient({ getList: () => [row] })
    const adapter = setup(client)
    await adapter.tasks.setDue(row.name, '2026-10-22')
    expect(client.callsOf('call', 'frappe.desk.form.utils.add_comment')).toHaveLength(0)
  })

  it('posts the "Due date removed" comment when the due date is cleared', async () => {
    const row = taskRow()
    const client = createFakeClient({ getList: () => [row] })
    const adapter = setup(client)
    await adapter.tasks.setDue(row.name, null)
    expect(client.callsOf('setValue')[0]!.args).toEqual({ exp_end_date: null })
    const content = (client.callsOf('call', 'frappe.desk.form.utils.add_comment')[0]!.args as Record<string, string>).content!
    expect(parseDueMovedComment({ content })).toMatchObject({ from: '2026-10-15', to: null })
  })
})

describe('tasks.create', () => {
  it('sends explicit status/priority, copies company from the project and marks the parent is_group first', async () => {
    const parent = taskRow({ name: 'TASK-2026-00001', is_group: 0, exp_end_date: '2026-11-01 00:00:00' })
    const client = createFakeClient({
      getList: (doctype, args) => {
        const filters = (args.filters ?? []) as Array<[string, string, string]>
        if (doctype === 'Task' && filters.some((f) => f[0] === 'name' && f[2] === parent.name)) return [parent]
        if (doctype === 'Task') return [taskRow({ name: 'Task-NEW', _assign: '["it@mannarubber.com"]', _user_tags: 'urgent' })]
        if (doctype === 'Project') return [{ name: 'PROJ-0001', company: 'Manna Group Headquarters' }]
        return []
      },
      insert: (doc) => ({ ...doc, name: 'Task-NEW' }),
    })
    const adapter = setup(client)
    const task = await adapter.tasks.create({ subject: '  Sub task ', parent_task: parent.name, assignees: ['it@mannarubber.com'], tags: ['urgent'] })

    const sv = client.callsOf('setValue')
    expect(sv[0]).toMatchObject({ doctype: 'Task', name: parent.name, args: { is_group: 1 } })
    const ins = client.callsOf('insert')[0]!.args as Record<string, unknown>
    expect(ins).toMatchObject({ doctype: 'Task', subject: 'Sub task', status: 'Open', priority: 'Medium', project: 'PROJ-0001', company: 'Manna Group Headquarters', parent_task: parent.name, exp_end_date: '2026-11-01 00:00:00', expected_time: 0, progress: 0 })
    expect(ins).not.toHaveProperty('assignees')
    expect(ins).not.toHaveProperty('act_start_date')
    // insert happens after the parent became a group
    expect(client.calls.findIndex((c) => c.kind === 'insert')).toBeGreaterThan(client.calls.findIndex((c) => c.kind === 'setValue'))

    const assign = client.callsOf('call', 'frappe.desk.form.assign_to.add')[0]!.args as Record<string, unknown>
    expect(assign).toMatchObject({ doctype: 'Task', name: 'Task-NEW', assign_to: ['it@mannarubber.com'], date: '2026-11-01', priority: 'Medium' })
    expect(client.callsOf('call', 'frappe.desk.doctype.tag.tag.add_tag')[0]!.args).toEqual({ tag: 'urgent', dt: 'Task', dn: 'Task-NEW' })
    expect(task.assignees).toEqual(['it@mannarubber.com'])
    expect(task.tags).toEqual(['urgent'])
  })

  it('does not resave the parent when it is already a group', async () => {
    const parent = taskRow({ name: 'TASK-2026-00001', is_group: 1 })
    const client = createFakeClient({ getList: (doctype) => (doctype === 'Task' ? [parent] : []) })
    const adapter = setup(client)
    await adapter.tasks.create({ subject: 'X', parent_task: parent.name, project: 'PROJ-0001', company: 'C' })
    expect(client.callsOf('setValue')).toHaveLength(0)
  })
})

describe('tasks.list filters (ARCHITECTURE §14 item 13)', () => {
  it('builds assignee like, status not in closed/template, order modified desc, limit 0', async () => {
    const client = createFakeClient({ getList: () => [] })
    const adapter = setup(client)
    await adapter.tasks.list({ project: 'PROJ-0001', assignee: 'it@mannarubber.com' })
    const args = client.callsOf('getList')[0]!.args as Record<string, unknown>
    expect(args.filters).toEqual([
      ['project', '=', 'PROJ-0001'],
      ['_assign', 'like', '%it@mannarubber.com%'],
      ['status', 'not in', ['Completed', 'Cancelled', 'Template']],
    ])
    expect(args.orderBy).toBe('modified desc')
    expect(args.limitPageLength).toBe(0)
    expect(args.fields).toContain('_assign')
    expect(args.fields).toContain('_user_tags')
    expect(args.fields).not.toContain('depends_on')

    await adapter.tasks.list({ projects: ['PROJ-0001', 'PROJ-0002'], includeClosed: true, status: ['Completed'] })
    expect((client.callsOf('getList')[1]!.args as Record<string, unknown>).filters).toEqual([
      ['project', 'in', ['PROJ-0001', 'PROJ-0002']],
      ['status', 'in', ['Completed']],
    ])
  })
})

describe('tasks.setDependencies / update', () => {
  it('replaces depends_on with {task} rows and update sends only writable fields as a dict', async () => {
    const client = createFakeClient({ setValue: (_dt, name, values) => ({ name, ...values }) })
    const adapter = setup(client)
    const t = await adapter.tasks.setDependencies('TASK-1', ['TASK-2', 'TASK-1', 'TASK-3'])
    expect(client.callsOf('setValue')[0]!.args).toEqual({ depends_on: [{ task: 'TASK-2' }, { task: 'TASK-3' }] })
    expect(t.dependsOn).toEqual(['TASK-2', 'TASK-3'])

    await adapter.tasks.update('TASK-1', { is_milestone: true, exp_start_date: '2026-10-20', ...({ assignees: ['x'] } as object) }, { comment: '<p>note</p>' })
    expect(client.callsOf('setValue')[1]!.args).toEqual({ is_milestone: 1, exp_start_date: '2026-10-20 00:00:00' })
    expect(client.callsOf('call', 'frappe.desk.form.utils.add_comment')).toHaveLength(1)
  })
})
