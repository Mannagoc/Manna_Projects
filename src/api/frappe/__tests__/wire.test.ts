import { mergeUserRows } from '../../erpnext/projects'
import {
  type TaskWire,
  dependsOnRows,
  normalizeDisplayDate,
  parseAssign,
  parseDependsOn,
  parseTags,
  participantRows,
  projectPatchToWire,
  serializeAssign,
  serializeTags,
  taskPatchToWire,
  toComment,
  toDocPermissions,
  toMeeting,
  toNotification,
  toPermRow,
  toProject,
  toTask,
  toTimeEntry,
  toVersionEntry,
} from '../wire'

describe('_assign ↔ assignees', () => {
  it('parses the JSON list and tolerates empty / comma forms', () => {
    expect(parseAssign('["it@mannarubber.com", "mail@mannarubber.com"]')).toEqual(['it@mannarubber.com', 'mail@mannarubber.com'])
    expect(parseAssign('')).toEqual([])
    expect(parseAssign(null)).toEqual([])
    expect(parseAssign(undefined)).toEqual([])
    expect(parseAssign('a@x.com,b@x.com')).toEqual(['a@x.com', 'b@x.com'])
    expect(parseAssign(['a@x.com'])).toEqual(['a@x.com'])
  })
  it('round-trips', () => {
    const users = ['a@x.com', 'b@x.com']
    expect(parseAssign(serializeAssign(users))).toEqual(users)
    expect(serializeAssign([])).toBe('')
  })
})

describe('_user_tags ↔ tags', () => {
  it('parses "a,b" and tolerates a leading comma and spaces', () => {
    expect(parseTags('urgent,client')).toEqual(['urgent', 'client'])
    expect(parseTags(',urgent, client,')).toEqual(['urgent', 'client'])
    expect(parseTags('')).toEqual([])
    expect(parseTags(null)).toEqual([])
    expect(parseTags('a,a')).toEqual(['a'])
  })
  it('round-trips', () => {
    expect(parseTags(serializeTags(['x', 'y']))).toEqual(['x', 'y'])
  })
})

describe('depends_on ↔ dependsOn', () => {
  it('maps child rows to names and back', () => {
    expect(parseDependsOn([{ name: 'r1', task: 'TASK-2' }, { task: 'TASK-3' }, { task: 'TASK-2' }])).toEqual(['TASK-2', 'TASK-3'])
    expect(parseDependsOn(null)).toEqual([])
    expect(dependsOnRows(['TASK-2', ' TASK-3 ', 'TASK-2', ''])).toEqual([{ task: 'TASK-2' }, { task: 'TASK-3' }])
  })
})

describe('Task wire ↔ domain', () => {
  const wire: TaskWire = {
    name: 'TASK-2026-00001',
    subject: 'Build the thing',
    project: 'PROJ-0001',
    status: 'Working',
    priority: 'High',
    is_group: 1,
    is_milestone: 0,
    is_template: 0,
    exp_start_date: '2026-10-01 00:00:00',
    exp_end_date: '2026-10-24 18:00:00',
    expected_time: '4.5',
    progress: 40,
    completed_on: null,
    completed_by: null,
    actual_time: 1.25,
    creation: '2026-09-01 10:00:00.123456',
    modified: '2026-10-18 09:30:00.000001',
    owner: 'melvinmathew@mannarubber.com',
    modified_by: 'melvinmathew@mannarubber.com',
    _assign: '["it@mannarubber.com"]',
    _user_tags: ',urgent',
    depends_on: [{ name: 'abc', task: 'TASK-2026-00002' }],
  }

  it('converts checks to booleans, numbers, dates and the derived arrays', () => {
    const t = toTask(wire)
    expect(t.is_group).toBe(true)
    expect(t.is_milestone).toBe(false)
    expect(t.expected_time).toBe(4.5)
    expect(t.progress).toBe(40)
    expect(t.actual_time).toBe(1.25)
    expect(t.exp_end_date).toBe('2026-10-24 18:00:00')
    expect(t.creation).toBe('2026-09-01 10:00:00')
    expect(t.modified).toBe('2026-10-18 09:30:00')
    expect(t.assignees).toEqual(['it@mannarubber.com'])
    expect(t.tags).toEqual(['urgent'])
    expect(t.dependsOn).toEqual(['TASK-2026-00002'])
    expect(t.status).toBe('Working')
    expect(t.priority).toBe('High')
  })

  it('defaults unknown status/priority and missing fields safely', () => {
    const t = toTask({ name: 'X', status: 'Template', priority: null })
    expect(t.status).toBe('Open')
    expect(t.priority).toBe('Medium')
    expect(t.assignees).toEqual([])
    expect(t.tags).toEqual([])
    expect(t.dependsOn).toEqual([])
    expect(t.exp_end_date).toBeNull()
  })

  it('taskPatchToWire: booleans → 0/1, dates normalised, undefined dropped, unknown keys ignored, act_* allowed only when given', () => {
    const w = taskPatchToWire({
      is_group: true,
      is_milestone: false,
      exp_end_date: '2026-10-24',
      completed_on: '2026-10-20 10:00:00',
      subject: 'S',
      progress: undefined,
      review_date: null,
      ...({ assignees: ['x'], bogus: 1 } as object),
    })
    expect(w).toEqual({ is_group: 1, is_milestone: 0, exp_end_date: '2026-10-24 00:00:00', completed_on: '2026-10-20', subject: 'S', review_date: null })
    expect(w).not.toHaveProperty('assignees')
    expect(w).not.toHaveProperty('progress')
  })

  it('round-trips a patch through toTask', () => {
    const patch = { status: 'Completed' as const, progress: 100, completed_on: '2026-10-19', completed_by: 'me@x.com', is_milestone: true }
    const t = toTask({ name: 'T', ...taskPatchToWire(patch) })
    expect(t.status).toBe('Completed')
    expect(t.progress).toBe(100)
    expect(t.completed_on).toBe('2026-10-19')
    expect(t.completed_by).toBe('me@x.com')
    expect(t.is_milestone).toBe(true)
  })
})

describe('Project wire ↔ domain', () => {
  it('maps users rows to ProjectUser + memberIds and keeps v16 statuses', () => {
    const p = toProject({
      name: 'PROJ-0001',
      project_name: 'Manna IT Developments',
      status: 'On hold',
      priority: 'High',
      percent_complete: '33.333',
      expected_start_date: '2026-08-01',
      users: [
        { user: 'it@mannarubber.com', full_name: 'Paul sunny', email: 'it@mannarubber.com', image: null },
        { user: 'mail@mannarubber.com', full_name: null },
      ],
    })
    expect(p.status).toBe('On hold')
    expect(p.priority).toBe('High')
    expect(p.percent_complete).toBeCloseTo(33.333)
    expect(p.is_active).toBe('Yes')
    expect(p.percent_complete_method).toBe('Task Completion')
    expect(p.memberIds).toEqual(['it@mannarubber.com', 'mail@mannarubber.com'])
    expect(p.users[1]).toEqual({ user: 'mail@mannarubber.com', full_name: 'mail@mannarubber.com', email: 'mail@mannarubber.com', image: null })
  })

  it('projectPatchToWire keeps only writable fields', () => {
    expect(projectPatchToWire({ project_name: 'X', expected_end_date: '2026-12-31 00:00:00', ...({ memberIds: [] } as object) })).toEqual({ project_name: 'X', expected_end_date: '2026-12-31' })
  })

  it('mergeUserRows keeps existing rows (with name) and appends new {user} rows', () => {
    const rows = mergeUserRows([{ name: 'r1', user: 'a@x.com', full_name: 'A' }, { name: 'r2', user: 'b@x.com' }], ['b@x.com', 'c@x.com'])
    expect(rows).toEqual([{ name: 'r2', user: 'b@x.com' }, { user: 'c@x.com' }])
  })
})

describe('Version data normalisation (LIVE_SITE_FACTS date_format dd-mm-yyyy)', () => {
  it('normalizeDisplayDate handles dates, datetimes, ISO passthrough and non-dates', () => {
    expect(normalizeDisplayDate('24-10-2026')).toBe('2026-10-24')
    expect(normalizeDisplayDate('24-10-2026 18:30:00')).toBe('2026-10-24 18:30:00')
    expect(normalizeDisplayDate('5-1-2026')).toBe('2026-01-05')
    expect(normalizeDisplayDate('2026-10-24')).toBe('2026-10-24')
    expect(normalizeDisplayDate('2026-10-24 18:30:00.5')).toBe('2026-10-24 18:30:00')
    expect(normalizeDisplayDate('100.000')).toBeNull()
    expect(normalizeDisplayDate('Working')).toBeNull()
    expect(normalizeDisplayDate('10/24/2026', 'mm/dd/yyyy')).toBe('2026-10-24')
    expect(normalizeDisplayDate('24.10.2026', 'dd.mm.yyyy')).toBe('2026-10-24')
  })

  it('toVersionEntry parses data JSON and converts dd-mm-yyyy old/new values to ISO', () => {
    const v = toVersionEntry({
      name: 'v1',
      owner: 'melvinmathew@mannarubber.com',
      creation: '2026-10-18 09:00:00.1',
      docname: 'TASK-2026-00001',
      data: JSON.stringify({
        changed: [
          ['exp_end_date', '20-10-2026 00:00:00', '24-10-2026 00:00:00'],
          ['status', 'Open', 'Working'],
          ['progress', '0.000', '40.000'],
          ['completed_on', null, '19-10-2026'],
        ],
        added: [['depends_on', { task: 'TASK-2026-00002', doctype: 'Task Depends On' }]],
        removed: [],
        row_changed: [],
      }),
    })
    expect(v.docname).toBe('TASK-2026-00001')
    expect(v.creation).toBe('2026-10-18 09:00:00')
    expect(v.changed).toEqual([
      ['exp_end_date', '2026-10-20 00:00:00', '2026-10-24 00:00:00'],
      ['status', 'Open', 'Working'],
      ['progress', '0.000', '40.000'],
      ['completed_on', null, '2026-10-19'],
      ['depends_on', null, 'TASK-2026-00002'],
    ])
  })

  it('tolerates malformed data and uses the fallback docname', () => {
    const v = toVersionEntry({ name: 'v2', data: 'not json' }, 'dd-mm-yyyy', 'TASK-9')
    expect(v.changed).toEqual([])
    expect(v.docname).toBe('TASK-9')
  })
})

describe('other records', () => {
  it('toComment falls back to owner / user_info for the author', () => {
    const c = toComment(
      { name: 'c1', content: '<p>hi</p>', owner: 'it@mannarubber.com', creation: '2026-10-18 10:00:00.5', comment_type: 'Comment' },
      { reference_doctype: 'Task', reference_name: 'TASK-1', users: { 'it@mannarubber.com': { fullname: 'Paul sunny' } } },
    )
    expect(c.comment_email).toBe('it@mannarubber.com')
    expect(c.comment_by).toBe('Paul sunny')
    expect(c.modified).toBe('2026-10-18 10:00:00')
    expect(c.reference_name).toBe('TASK-1')
  })

  it('toDocPermissions converts the 0/1 dict', () => {
    const p = toDocPermissions({ read: 1, write: 0, create: 1, if_owner: {}, has_if_owner_enabled: false })
    expect(p.read).toBe(true)
    expect(p.write).toBe(false)
    expect(p.create).toBe(true)
    expect(p.delete).toBe(false)
  })

  it('toTimeEntry derives the date from from_time, else the sheet start_date', () => {
    const sheet = { name: 'TS-2026-00001', employee: 'HR-EMP-1', user: 'me@x.com', owner: 'me@x.com', docstatus: 0 as const, start_date: '2026-10-18' }
    const a = toTimeEntry({ name: 'row1', task: 'TASK-1', hours: '1.5', from_time: '2026-10-19 09:00:00' }, sheet)
    expect(a).toMatchObject({ name: 'TS-2026-00001', row: 'row1', task: 'TASK-1', hours: 1.5, date: '2026-10-19', user: 'me@x.com', employee: 'HR-EMP-1', docstatus: 0 })
    const b = toTimeEntry({ name: 'row2', task: 'TASK-1', hours: 2 }, sheet)
    expect(b.date).toBe('2026-10-18')
  })

  it('toMeeting maps the Event and User participants; participantRows sets explicit emails', () => {
    const m = toMeeting({
      name: 'EV00001',
      subject: 'Daily',
      starts_on: '2026-10-19 09:00:00',
      status: 'Open',
      reference_doctype: 'Project',
      reference_docname: 'PROJ-0001',
      event_participants: [
        { reference_doctype: 'User', reference_docname: 'a@x.com', email: 'a@x.com' },
        { reference_doctype: 'Contact', reference_docname: 'C-1', email: 'c@x.com' },
      ],
    })
    expect(m.project).toBe('PROJ-0001')
    expect(m.participants).toEqual(['a@x.com', 'c@x.com'])
    expect(participantRows(['a@x.com', 'a@x.com'])).toEqual([{ reference_doctype: 'User', reference_docname: 'a@x.com', email: 'a@x.com' }])
  })

  it('toNotification and toPermRow', () => {
    expect(toNotification({ name: 'n1', subject: '<b>X</b> assigned', type: 'Assignment', read: 0, creation: '2026-10-19 08:00:00' })).toMatchObject({ name: 'n1', type: 'Assignment', read: false })
    const row = toPermRow({ doctype: 'Custom DocPerm', parent: 'Task', role: 'Projects User', permlevel: '0', read: 1, write: 1, if_owner: 0 }, 'Task')
    expect(row).toMatchObject({ doctype: 'Task', role: 'Projects User', permlevel: 0, read: true, write: true, custom: true, if_owner: false })
  })
})
