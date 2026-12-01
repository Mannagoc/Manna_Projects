import { describe, expect, it } from 'vitest'
import type { PermRow } from '../types'
import { buildPermissionPlan, describeStep, grantedFlags, isHrRow } from '../permissionPlan'

function row(doctype: string, role: string, flags: Partial<PermRow> = {}): PermRow {
  return {
    doctype,
    role,
    permlevel: 0,
    read: false,
    write: false,
    create: false,
    delete: false,
    submit: false,
    cancel: false,
    amend: false,
    report: false,
    export: false,
    import: false,
    share: false,
    print: false,
    email: false,
    if_owner: false,
    ...flags,
  }
}

const full = { read: true, write: true, create: true, delete: true, report: true, export: true, share: true, print: true, email: true }

describe('buildPermissionPlan', () => {
  it('skips doctypes that are not loaded', () => {
    expect(buildPermissionPlan({}).steps).toEqual([])
  })

  it('adds the missing Projects Manager row on Task with the extra flags', () => {
    const plan = buildPermissionPlan({ Task: [row('Task', 'Projects User', full)] })
    const add = plan.steps.find((s) => s.role === 'Projects Manager')
    expect(add?.action).toBe('add')
    // read comes with `add`; everything else is granted explicitly
    expect(add?.changes).toEqual({ write: true, create: true, delete: true, report: true, export: true, share: true, print: true, email: true })
    const update = plan.steps.find((s) => s.role === 'Projects User')
    expect(update?.action).toBe('update')
    expect(update?.changes).toEqual({ write: false, create: false, delete: false })
    expect(update?.description).toContain('remove write, create, delete')
  })

  it('produces no step when a rule is already satisfied', () => {
    const plan = buildPermissionPlan({
      Task: [row('Task', 'Projects Manager', full), row('Task', 'Projects User', { read: true, report: true })],
      Project: [row('Project', 'Projects User', { read: true })],
      Timesheet: [row('Timesheet', 'Projects User', { read: true, write: true, create: true, if_owner: true })],
      ToDo: [row('ToDo', 'Projects Manager', { read: true })],
      Version: [row('Version', 'Projects Manager', { read: true, export: true })],
    })
    expect(plan.steps).toEqual([])
  })

  it('adds a read-only row for ToDo and Version when missing', () => {
    const plan = buildPermissionPlan({ ToDo: [], Version: [row('Version', 'System Manager', full)] })
    expect(plan.steps.map((s) => [s.doctype, s.action, s.changes])).toEqual([
      ['ToDo', 'add', {}],
      ['Version', 'add', {}],
    ])
    expect(plan.steps[0]?.description).toContain('add a read-only row')
  })

  it('restricts Timesheet writes to own documents', () => {
    const plan = buildPermissionPlan({ Timesheet: [row('Timesheet', 'Projects User', { read: true, write: true, create: true, submit: true })] })
    expect(plan.steps).toHaveLength(1)
    expect(plan.steps[0]?.changes).toEqual({ if_owner: true })
  })

  it('ignores other permlevels and HR rows', () => {
    const plan = buildPermissionPlan({ Project: [row('Project', 'Projects User', { read: true, write: true }), row('Project', 'HR User', full)] })
    expect(plan.steps).toHaveLength(1)
    expect(plan.steps[0]?.changes).toEqual({ write: false })
    expect(isHrRow({ role: 'HR Manager' })).toBe(true)
    expect(isHrRow({ role: 'Projects User' })).toBe(false)
  })
})

describe('describeStep / grantedFlags', () => {
  it('describes grants and revokes', () => {
    expect(describeStep({ doctype: 'Task', role: 'Projects User', action: 'update', changes: { write: false, read: true } })).toBe('Task · Projects User: grant read; remove write')
  })
  it('lists granted flags', () => {
    expect(grantedFlags(row('Timesheet', 'Projects User', { read: true, write: true, if_owner: true }))).toBe('read, write (own documents only)')
    expect(grantedFlags(row('Task', 'Nobody'))).toBe('nothing')
  })
})
