/**
 * Mock adapter semantics (ARCHITECTURE §6, §9, §10, §14). Every test builds a
 * fresh in-memory adapter (no localStorage, zero latency, fixed clock).
 */
import { describe, expect, it } from 'vitest'
import { type MockAdapter, createMockAdapter } from '@/api/mock/mockAdapter'
import { DEMO_ADMIN_EMAIL, DEMO_PM_EMAIL, DEMO_USERS, buildSeed, demoUser } from '@/api/mock/seed'
import { DB_KEY, SESSION_KEY, type StorageLike } from '@/api/mock/db'
import { type AdapterError, isAdapterError } from '@/api/adapter'
import { extensions, originalDue } from '@/domain/deadlines'
import { isCompletionComment, isDueMovedComment, mentionHtml, parseCompletionComment, parseDueMovedComment } from '@/domain/comments'
import { addDays, dateOnly } from '@/domain/dates'
import { TODAY } from '@/test/fixtures'

const ARUN = demoUser('arun').name
const PRIYA = demoUser('priya').name
const VIJAY = demoUser('vijay').name
const BASE = new Date(2026, 9, 14, 10, 30, 0) // == TODAY, 10:30 local

interface Harness {
  adapter: MockAdapter
  advanceDays(n: number): void
}

function harness(storage: StorageLike | null = null, start: Date = BASE): Harness {
  let clock = start
  const adapter = createMockAdapter({ latency: 0, storage, now: () => clock })
  return {
    adapter,
    advanceDays(n) {
      clock = new Date(clock.getTime() + n * 86_400_000)
    },
  }
}

async function asPm(): Promise<Harness> {
  const h = harness()
  await h.adapter.auth.loginAs(DEMO_PM_EMAIL)
  return h
}

function memoryStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v)
    },
    removeItem: (k) => {
      map.delete(k)
    },
  }
}

async function failure(p: Promise<unknown>): Promise<AdapterError> {
  try {
    await p
  } catch (e) {
    if (isAdapterError(e)) return e
    throw e
  }
  throw new Error('expected the call to reject')
}

function projectNamed(adapter: MockAdapter, title: string): string {
  const p = adapter.db().projects.find((x) => x.project_name === title)
  if (!p) throw new Error(`seed has no project "${title}"`)
  return p.name
}

/** A fresh project with two open tasks, the first assigned to Arun. */
async function projectWithTasks(adapter: MockAdapter, users: string[] = []) {
  const project = await adapter.projects.create({ project_name: `Test project ${Math.random().toString(36).slice(2)}`, users })
  const a = await adapter.tasks.create({ subject: 'Task A', project: project.name, assignees: [ARUN], exp_end_date: `${addDays(TODAY, -2)} 00:00:00` })
  const b = await adapter.tasks.create({ subject: 'Task B', project: project.name, exp_end_date: `${addDays(TODAY, 5)} 00:00:00` })
  return { project, a, b }
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

describe('mock auth', () => {
  it('logs in any seeded email with the password "demo"', async () => {
    const { adapter } = harness()
    const user = await adapter.auth.login(DEMO_PM_EMAIL, 'demo')
    expect(user).toMatchObject({ name: DEMO_PM_EMAIL, full_name: 'Melvin Mathew', canEdit: true, isAdmin: false, mode: 'mock', enabled: true })
    expect(user.roles).toContain('Projects Manager')
    expect(await adapter.users.me()).toMatchObject({ name: DEMO_PM_EMAIL })
  })

  it('rejects a wrong password or an unknown email with an auth error', async () => {
    const { adapter } = harness()
    const wrong = await failure(adapter.auth.login(DEMO_PM_EMAIL, 'nope'))
    expect(wrong.isAuth).toBe(true)
    expect(wrong.status).toBe(401)
    expect((await failure(adapter.auth.login('nobody@mannarubber.com', 'demo'))).isAuth).toBe(true)
    expect((await failure(adapter.users.me())).isAuth).toBe(true)
  })

  it('matches the email case-insensitively', async () => {
    const { adapter } = harness()
    expect((await adapter.auth.login(DEMO_PM_EMAIL.toUpperCase(), 'demo')).name).toBe(DEMO_PM_EMAIL)
  })

  it('loginAs switches to any seeded user without a password and reflects their role', async () => {
    const { adapter } = harness()
    expect(await adapter.auth.loginAs(ARUN)).toMatchObject({ canEdit: false, isAdmin: false, employee: 'HR-EMP-00017' })
    expect(await adapter.auth.loginAs(DEMO_ADMIN_EMAIL)).toMatchObject({ canEdit: true, isAdmin: true })
    expect(await adapter.auth.loginAs(DEMO_PM_EMAIL)).toMatchObject({ canEdit: true, isAdmin: false })
    expect((await failure(adapter.auth.loginAs('ghost@mannarubber.com'))).isAuth).toBe(true)
  })

  it('demoLogins lists the 9 seeded users with 2 who can edit', () => {
    const { adapter } = harness()
    const logins = adapter.auth.demoLogins()
    expect(logins).toHaveLength(9)
    expect(logins.filter((l) => l.canEdit).map((l) => l.email).sort()).toEqual([DEMO_ADMIN_EMAIL, DEMO_PM_EMAIL].sort())
  })

  it('logout ends the session; restore returns null without a persisted session', async () => {
    const { adapter } = harness()
    await adapter.auth.loginAs(DEMO_PM_EMAIL)
    await adapter.auth.logout()
    expect((await failure(adapter.users.me())).isAuth).toBe(true)
    expect(await adapter.auth.restore()).toBeNull()
  })

  it('persists the session and the database in the given storage', async () => {
    const storage = memoryStorage()
    const first = harness(storage)
    await first.adapter.auth.login(ARUN, 'demo')
    expect(storage.map.has(SESSION_KEY)).toBe(true)
    expect(storage.map.has(DB_KEY)).toBe(true)

    const second = harness(storage)
    expect(await second.adapter.auth.restore()).toMatchObject({ name: ARUN })
  })

  it('every call needs a signed-in user', async () => {
    const { adapter } = harness()
    expect((await failure(adapter.tasks.list({}))).isAuth).toBe(true)
    expect((await failure(adapter.projects.list())).isAuth).toBe(true)
  })

  it('members get a read-only permission set; a PM can write', async () => {
    const { adapter } = harness()
    await adapter.auth.loginAs(ARUN)
    const someTask = adapter.db().tasks[0]!.name
    expect((await adapter.tasks.get(someTask)).permissions).toMatchObject({ read: true, write: false, create: false, delete: false })
    expect((await failure(adapter.tasks.create({ subject: 'nope' }))).isPermission).toBe(true)
    expect((await failure(adapter.tasks.update(someTask, { subject: 'nope' }))).isPermission).toBe(true)
    await adapter.auth.loginAs(DEMO_PM_EMAIL)
    expect((await adapter.tasks.get(someTask)).permissions).toMatchObject({ write: true, create: true, delete: true })
  })
})

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

describe('mock seed', () => {
  const db = buildSeed(TODAY)

  it('builds a believable workspace: ≥ 6 projects, ≥ 60 tasks, 4 spaces, 9 users', () => {
    expect(db.projects.length).toBeGreaterThanOrEqual(6)
    expect(db.tasks.length).toBeGreaterThanOrEqual(60)
    expect(db.spaces.map((s) => s.name).sort()).toEqual(['Engineering', 'IT', 'Operations', 'Sales & Export'])
    expect(db.users).toHaveLength(9)
    expect(db.users.every((u) => u.enabled)).toBe(true)
  })

  it('contains both melvinmathew@ and mail@ with the documented roles', () => {
    const melvin = db.users.find((u) => u.name === 'melvinmathew@mannarubber.com')
    const eldhose = db.users.find((u) => u.name === 'mail@mannarubber.com')
    expect(melvin?.roles).toContain('Projects Manager')
    expect(melvin?.roles).not.toContain('System Manager')
    expect(eldhose?.roles).toEqual(expect.arrayContaining(['System Manager', 'Projects Manager']))
    expect(DEMO_USERS.filter((u) => !u.roles.includes('Projects Manager'))).toHaveLength(7)
  })

  it('has overdue tasks, late completions, moved deadlines and a Completed project with full history', () => {
    expect(db.tasks.filter((t) => t.status === 'Overdue').length).toBeGreaterThan(0)
    expect(db.tasks.some((t) => t.status === 'Completed' && t.completed_on! > dateOnly(t.exp_end_date)!)).toBe(true)
    expect(db.versions.some((v) => v.changed.some((c) => c[0] === 'exp_end_date'))).toBe(true)
    expect(db.comments.some((c) => isDueMovedComment(c))).toBe(true)
    expect(db.comments.some((c) => isCompletionComment(c))).toBe(true)

    const completed = db.projects.filter((p) => p.status === 'Completed')
    expect(completed).toHaveLength(1)
    expect(completed[0]!.percent_complete).toBe(100)
    const its = db.tasks.filter((t) => t.project === completed[0]!.name)
    expect(its.length).toBeGreaterThan(5)
    expect(its.every((t) => t.status === 'Completed')).toBe(true)
    expect(completed[0]!.actual_end_date).not.toBeNull()
  })

  it('reproduces ERPNext invariants: closed tasks have no _assign, completed ones carry completed_on/by and progress 100', () => {
    for (const t of db.tasks) {
      if (t.status === 'Completed') {
        expect(t.assignees).toEqual([])
        expect(t.completed_on).not.toBeNull()
        expect(t.completed_by).not.toBeNull()
        expect(t.progress).toBe(100)
      }
      if (t.status === 'Cancelled') expect(t.assignees).toEqual([])
      if (t.parent_task) {
        const parent = db.tasks.find((p) => p.name === t.parent_task)!
        expect(parent.is_group).toBe(true)
        expect(parent.dependsOn).toContain(t.name)
      }
    }
  })

  it('percent_complete follows the Task Completion method', () => {
    for (const p of db.projects) {
      const mine = db.tasks.filter((t) => t.project === p.name)
      const closed = mine.filter((t) => t.status === 'Completed' || t.status === 'Cancelled').length
      expect(p.percent_complete).toBe(Math.round((closed / mine.length) * 10000) / 100)
    }
  })

  it('has past stand-ups, the completed project’s reviews and an Open meeting today', () => {
    const today = db.events.filter((e) => e.starts_on.startsWith(TODAY))
    expect(today).toHaveLength(1)
    expect(today[0]!.status).toBe('Open')
    expect(db.events.filter((e) => e.status === 'Completed' && e.project === null).length).toBeGreaterThanOrEqual(8)
    expect(db.events.filter((e) => e.project !== null)).toHaveLength(3)
  })

  it('has notifications, timesheets, follows, attachments and tags', () => {
    expect(db.notifications.some((n) => n.type === 'Assignment' && !n.read)).toBe(true)
    expect(db.notifications.some((n) => n.type === 'Mention')).toBe(true)
    expect(db.timeEntries.length).toBeGreaterThan(20)
    expect(db.follows.length).toBeGreaterThan(0)
    expect(db.files).toHaveLength(2)
    expect(db.tags).toEqual(expect.arrayContaining(['safety', 'quality', 'procurement']))
  })

  it('is deterministic and relative to today (never goes stale)', () => {
    expect(buildSeed(TODAY)).toEqual(db)
    const later = buildSeed('2026-11-14')
    expect(later.tasks).toHaveLength(db.tasks.length)
    const i = db.tasks.findIndex((t) => t.exp_end_date)
    expect(dateOnly(later.tasks[i]!.exp_end_date)).toBe(addDays(dateOnly(db.tasks[i]!.exp_end_date)!, 31))
    expect(later.projects[0]!.expected_start_date).toBe(addDays(db.projects[0]!.expected_start_date!, 31))
  })

  it('exposes the seed through the adapter', async () => {
    const { adapter } = await asPm()
    expect(adapter.today()).toBe(TODAY)
    const projects = await adapter.projects.list()
    expect(projects.length).toBeGreaterThanOrEqual(6)
    expect(projects.every((p) => Array.isArray(p.memberIds) && p.memberIds.length > 0)).toBe(true)
    expect((await adapter.users.list()).map((u) => u.full_name)).toEqual([...DEMO_USERS.map((u) => u.full_name)].sort((a, b) => a.localeCompare(b)))
    expect(await adapter.spaces.list()).toHaveLength(4)
  })
})

// ---------------------------------------------------------------------------
// tasks.list
// ---------------------------------------------------------------------------

describe('mock tasks.list', () => {
  it('excludes Completed/Cancelled by default; includeClosed adds them; a status filter wins', async () => {
    const { adapter } = await asPm()
    const open = await adapter.tasks.list({})
    expect(open.length).toBeGreaterThan(0)
    expect(open.every((t) => t.status !== 'Completed' && t.status !== 'Cancelled')).toBe(true)
    const all = await adapter.tasks.list({ includeClosed: true })
    expect(all.length).toBe(adapter.db().tasks.length)
    const done = await adapter.tasks.list({ status: ['Completed'] })
    expect(done.length).toBeGreaterThan(0)
    expect(done.every((t) => t.status === 'Completed')).toBe(true)
    const two = await adapter.tasks.list({ status: ['Overdue', 'Working'] })
    expect(two.every((t) => t.status === 'Overdue' || t.status === 'Working')).toBe(true)
  })

  it('filters by project / projects', async () => {
    const { adapter } = await asPm()
    const p1 = projectNamed(adapter, 'Crumb Rubber Grinder Line')
    const p2 = projectNamed(adapter, 'Autoclave Rebuild')
    const one = await adapter.tasks.list({ project: p1, includeClosed: true })
    expect(one.length).toBeGreaterThan(10)
    expect(one.every((t) => t.project === p1)).toBe(true)
    const both = await adapter.tasks.list({ projects: [p1, p2], includeClosed: true })
    expect(both.every((t) => t.project === p1 || t.project === p2)).toBe(true)
    expect(both.length).toBeGreaterThan(one.length)
  })

  it('filters by assignee', async () => {
    const { adapter } = await asPm()
    const mine = await adapter.tasks.list({ assignee: ARUN })
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.every((t) => t.assignees.includes(ARUN))).toBe(true)
  })

  it('filters by parent (direct children only)', async () => {
    const { adapter } = await asPm()
    const parent = adapter.db().tasks.find((t) => t.is_group && t.status !== 'Completed')!
    const kids = await adapter.tasks.list({ parent: parent.name, includeClosed: true })
    expect(kids.length).toBeGreaterThan(0)
    expect(kids.every((t) => t.parent_task === parent.name)).toBe(true)
    expect(kids.length).toBe(adapter.db().tasks.filter((t) => t.parent_task === parent.name).length)
  })

  it('searches subject/name case-insensitively', async () => {
    const { adapter } = await asPm()
    const hits = await adapter.tasks.list({ search: 'GRINDER', includeClosed: true })
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((t) => t.subject.toLowerCase().includes('grinder') || t.name.toLowerCase().includes('grinder'))).toBe(true)
    expect(await adapter.tasks.list({ search: 'zzzz-no-such-task' })).toEqual([])
  })

  it('applies limit and modifiedSince, newest first', async () => {
    const { adapter } = await asPm()
    expect(await adapter.tasks.list({ limit: 3 })).toHaveLength(3)
    const created = await adapter.tasks.create({ subject: 'Fresh task' })
    const recent = await adapter.tasks.list({ modifiedSince: `${TODAY} 10:00:00` })
    expect(recent.map((t) => t.name)).toEqual([created.name])
    expect(await adapter.tasks.list({ modifiedSince: `${TODAY} 11:00:00` })).toEqual([])
    const list = await adapter.tasks.list({})
    expect(list[0]!.name).toBe(created.name)
    for (let i = 1; i < list.length; i++) expect(list[i - 1]!.creation >= list[i]!.creation).toBe(true)
  })

  it('returns copies, not live rows', async () => {
    const { adapter } = await asPm()
    const [first] = await adapter.tasks.list({})
    first!.subject = 'mutated'
    expect(adapter.db().tasks.find((t) => t.name === first!.name)!.subject).not.toBe('mutated')
  })
})

// ---------------------------------------------------------------------------
// tasks.create / get / update
// ---------------------------------------------------------------------------

describe('mock tasks.create', () => {
  it('defaults to Open / Medium, takes the project company and shows up in the list', async () => {
    const { adapter } = await asPm()
    const p1 = projectNamed(adapter, 'Crumb Rubber Grinder Line')
    const t = await adapter.tasks.create({ subject: '  New task  ', project: p1 })
    expect(t).toMatchObject({ subject: 'New task', status: 'Open', priority: 'Medium', project: p1, progress: 0, assignees: [], tags: [], dependsOn: [] })
    expect(t.name).toMatch(/^TASK-2026-\d{5}$/)
    expect(t.owner).toBe(DEMO_PM_EMAIL)
    expect(t.creation).toBe(`${TODAY} 10:30:00`)
    expect((await adapter.tasks.list({ project: p1 })).some((x) => x.name === t.name)).toBe(true)
  })

  it('under a parent: marks the parent is_group, adds the child to its dependency list, inherits project and due date', async () => {
    const { adapter } = await asPm()
    const p1 = projectNamed(adapter, 'Crumb Rubber Grinder Line')
    const parent = await adapter.tasks.create({ subject: 'Leaf parent', project: p1, exp_end_date: `${addDays(TODAY, 10)} 00:00:00` })
    expect(parent.is_group).toBe(false)

    const child = await adapter.tasks.create({ subject: 'Child', parent_task: parent.name })
    expect(child.parent_task).toBe(parent.name)
    expect(child.project).toBe(p1)
    expect(child.company).toBe(parent.company)
    expect(child.exp_end_date).toBe(parent.exp_end_date)

    const detail = await adapter.tasks.get(parent.name)
    expect(detail.task.is_group).toBe(true)
    expect(detail.task.dependsOn).toContain(child.name)
    expect(detail.subtasks.map((t) => t.name)).toEqual([child.name])
    expect(detail.versions.some((v) => v.changed.some((c) => c[0] === 'is_group' && c[2] === 1))).toBe(true)
  })

  it('refuses an open subtask under a Completed parent', async () => {
    const { adapter } = await asPm()
    const done = adapter.db().tasks.find((t) => t.status === 'Completed')!
    const err = await failure(adapter.tasks.create({ subject: 'Too late', parent_task: done.name }))
    expect(err.isValidation).toBe(true)
  })

  it('validates subject, dates and progress', async () => {
    const { adapter } = await asPm()
    expect((await failure(adapter.tasks.create({ subject: '   ' }))).status).toBe(417)
    expect((await failure(adapter.tasks.create({ subject: 'x', exp_start_date: `${TODAY} 00:00:00`, exp_end_date: `${addDays(TODAY, -1)} 00:00:00` }))).isValidation).toBe(true)
    expect((await failure(adapter.tasks.create({ subject: 'x', progress: 120 }))).isValidation).toBe(true)
    expect((await failure(adapter.tasks.create({ subject: 'x', project: 'PROJ-9999' }))).isNotFound).toBe(true)
  })

  it('with assignees and tags: assigns, notifies, registers the tags', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Tagged', assignees: [ARUN, PRIYA], tags: ['new-tag', ' new-tag '] })
    expect(t.assignees).toEqual([ARUN, PRIYA])
    expect(t.tags).toEqual(['new-tag'])
    expect(await adapter.tags.list()).toContain('new-tag')
    await adapter.auth.loginAs(ARUN)
    const mine = await adapter.notifications.list()
    expect(mine.some((n) => n.type === 'Assignment' && n.document_name === t.name && n.from_user === DEMO_PM_EMAIL && !n.read)).toBe(true)
  })

  it('cannot be created as Overdue unless really past due (§14.6)', async () => {
    const { adapter } = await asPm()
    const future = await adapter.tasks.create({ subject: 'x', status: 'Overdue', exp_end_date: `${addDays(TODAY, 3)} 00:00:00` })
    expect(future.status).toBe('Open')
    const past = await adapter.tasks.create({ subject: 'y', status: 'Overdue', exp_end_date: `${addDays(TODAY, -3)} 00:00:00` })
    expect(past.status).toBe('Overdue')
  })
})

describe('mock tasks.update / bulkUpdate / get', () => {
  it('writes a Version entry for every changed field and stamps modified_by', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Before', priority: 'Low' })
    const after = await adapter.tasks.update(t.name, { subject: 'After', priority: 'High', expected_time: 4 })
    expect(after).toMatchObject({ subject: 'After', priority: 'High', expected_time: 4, modified_by: DEMO_PM_EMAIL })
    const versions = await adapter.tasks.versions(t.name)
    expect(versions).toHaveLength(1)
    expect(versions[0]!.changed).toEqual(
      expect.arrayContaining([
        ['subject', 'Before', 'After'],
        ['priority', 'Low', 'High'],
        ['expected_time', 0, 4],
      ]),
    )
    expect(versions[0]!.owner).toBe(DEMO_PM_EMAIL)
    expect((await adapter.tasks.versionsFor([t.name]))[t.name]).toHaveLength(1)
  })

  it('a no-op patch writes nothing; an optional comment is posted', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Same' })
    await adapter.tasks.update(t.name, { subject: 'Same' })
    expect(await adapter.tasks.versions(t.name)).toEqual([])
    await adapter.tasks.update(t.name, { progress: 25 }, { comment: '<p>Quarter done</p>' })
    expect((await adapter.comments.list(t.name)).map((c) => c.content)).toEqual(['<p>Quarter done</p>'])
  })

  it('"Overdue" sent by the client is reverted unless the task really is past due (§14.6)', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Future', exp_end_date: `${addDays(TODAY, 3)} 00:00:00` })
    expect((await adapter.tasks.update(t.name, { status: 'Overdue' })).status).toBe('Open')
    const noDue = await adapter.tasks.create({ subject: 'No due' })
    expect((await adapter.tasks.update(noDue.name, { status: 'Overdue' })).status).toBe('Open')
  })

  it('validates progress bounds, date order and completed_on in the future', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'V', exp_start_date: `${TODAY} 00:00:00`, exp_end_date: `${addDays(TODAY, 2)} 00:00:00` })
    expect((await failure(adapter.tasks.update(t.name, { progress: -1 }))).isValidation).toBe(true)
    expect((await failure(adapter.tasks.update(t.name, { exp_end_date: `${addDays(TODAY, -1)} 00:00:00` }))).isValidation).toBe(true)
    expect((await failure(adapter.tasks.update(t.name, { completed_on: addDays(TODAY, 1) }))).isValidation).toBe(true)
    expect((await adapter.tasks.get(t.name)).task.progress).toBe(0) // rolled back
  })

  it('bulkUpdate patches several tasks', async () => {
    const { adapter } = await asPm()
    const a = await adapter.tasks.create({ subject: 'A' })
    const b = await adapter.tasks.create({ subject: 'B' })
    const out = await adapter.tasks.bulkUpdate([a.name, b.name], { priority: 'Urgent' })
    expect(out.map((t) => t.priority)).toEqual(['Urgent', 'Urgent'])
  })

  it('get returns the full detail bundle', async () => {
    const { adapter } = await asPm()
    const rotor = adapter.db().tasks.find((t) => t.subject === 'Design review of grinder rotor assembly')!
    const d = await adapter.tasks.get(rotor.name)
    expect(d.task.name).toBe(rotor.name)
    expect(d.comments.length).toBeGreaterThan(0)
    expect(d.versions.length).toBeGreaterThan(0)
    expect(d.assignments.map((a) => a.user)).toEqual([ARUN])
    expect(d.assignments[0]!.status).toBe('Closed')
    expect(d.attachments.map((f) => f.file_name)).toEqual(['rotor-assembly-rev-C.dwg'])
    expect(d.timeEntries).toHaveLength(3)
    expect(d.tags).toEqual(['design'])
    expect(d.isFollowed).toBe(false)
    expect((await failure(adapter.tasks.get('TASK-2026-99999'))).isNotFound).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// tasks.setStatus (§6 transitions)
// ---------------------------------------------------------------------------

describe('mock tasks.setStatus', () => {
  it('Completed: progress 100, completed_on today, completed_by = first assignee, _assign cleared, ToDos closed', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Finish me', assignees: [ARUN, PRIYA], exp_end_date: `${addDays(TODAY, -2)} 00:00:00` })
    const done = await adapter.tasks.setStatus(t.name, 'Completed')
    expect(done).toMatchObject({ status: 'Completed', progress: 100, completed_on: TODAY, completed_by: ARUN, assignees: [] })
    const detail = await adapter.tasks.get(t.name)
    expect(detail.assignments.map((a) => [a.user, a.status])).toEqual([
      [ARUN, 'Closed'],
      [PRIYA, 'Closed'],
    ])
    expect((await adapter.tasks.list({ assignee: ARUN, includeClosed: true })).some((x) => x.name === t.name)).toBe(false)
  })

  it('Completed: posts the completion comment naming the previous assignees and the lateness', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Finish me', assignees: [ARUN, PRIYA], exp_end_date: `${addDays(TODAY, -2)} 00:00:00` })
    await adapter.tasks.setStatus(t.name, 'Completed')
    const comments = await adapter.comments.list(t.name)
    const completion = comments.find((c) => isCompletionComment(c))
    expect(completion).toBeDefined()
    expect(completion!.comment_email).toBe(DEMO_PM_EMAIL)
    expect(parseCompletionComment(completion!)).toEqual({ users: [ARUN, PRIYA], names: ['Arun Krishnan', 'Priya Nair'], date: TODAY, daysLate: 2 })
  })

  it('Completed with no assignee: completed_by and the comment fall back to the current user; "on time" / "no due date"', async () => {
    const { adapter } = await asPm()
    const onTime = await adapter.tasks.create({ subject: 'Solo', exp_end_date: `${addDays(TODAY, 1)} 00:00:00` })
    expect((await adapter.tasks.setStatus(onTime.name, 'Completed')).completed_by).toBe(DEMO_PM_EMAIL)
    const c1 = (await adapter.comments.list(onTime.name)).find((c) => isCompletionComment(c))!
    expect(parseCompletionComment(c1)).toMatchObject({ users: [DEMO_PM_EMAIL], daysLate: 0 })
    const noDue = await adapter.tasks.create({ subject: 'Undated' })
    await adapter.tasks.setStatus(noDue.name, 'Completed')
    const c2 = (await adapter.comments.list(noDue.name)).find((c) => isCompletionComment(c))!
    expect(parseCompletionComment(c2)?.daysLate).toBeNull()
  })

  it('Completed is refused while a dependency is still open (AdapterError with the blocking task as ref), and the task is left untouched', async () => {
    const { adapter } = await asPm()
    const dep = await adapter.tasks.create({ subject: 'Blocker', assignees: [ARUN] })
    const t = await adapter.tasks.create({ subject: 'Blocked', dependsOn: [dep.name], assignees: [PRIYA] })
    const err = await failure(adapter.tasks.setStatus(t.name, 'Completed'))
    expect(err.isValidation).toBe(true)
    expect(err.status).toBe(417)
    expect(err.ref).toBe(dep.name)
    expect(err.message).toContain(dep.name)
    const after = (await adapter.tasks.get(t.name)).task
    expect(after).toMatchObject({ status: 'Open', progress: 0, completed_on: null, assignees: [PRIYA] })
    expect((await adapter.comments.list(t.name)).some((c) => isCompletionComment(c))).toBe(false)

    await adapter.tasks.setStatus(dep.name, 'Cancelled')
    expect((await adapter.tasks.setStatus(t.name, 'Completed')).status).toBe('Completed')
  })

  it('a group task cannot be completed before its subtasks (they are dependencies)', async () => {
    const { adapter } = await asPm()
    const parent = await adapter.tasks.create({ subject: 'Parent' })
    const child = await adapter.tasks.create({ subject: 'Child', parent_task: parent.name })
    expect((await failure(adapter.tasks.setStatus(parent.name, 'Completed'))).ref).toBe(child.name)
    await adapter.tasks.setStatus(child.name, 'Completed')
    expect((await adapter.tasks.setStatus(parent.name, 'Completed')).status).toBe('Completed')
  })

  it('a seeded blocked milestone surfaces its first open dependency', async () => {
    const { adapter } = await asPm()
    const trial = adapter.db().tasks.find((t) => t.subject === 'Commissioning trial run with 200 kg batch')!
    const err = await failure(adapter.tasks.setStatus(trial.name, 'Completed'))
    expect(err.isValidation).toBe(true)
    expect(trial.dependsOn).toContain(err.ref)
  })

  it('Pending Review stamps review_date once', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Review me', review_date: null })
    expect((await adapter.tasks.setStatus(t.name, 'Pending Review')).review_date).toBe(TODAY)
    const dated = await adapter.tasks.create({ subject: 'Already dated', review_date: '2026-10-01' })
    expect((await adapter.tasks.setStatus(dated.name, 'Pending Review')).review_date).toBe('2026-10-01')
  })

  it('Working never writes act_start_date (§14.1: read-only, derived from Timesheets)', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Start me' })
    const working = await adapter.tasks.setStatus(t.name, 'Working')
    expect(working.status).toBe('Working')
    expect(working.act_start_date).toBeNull()
  })

  it('Completed never writes act_end_date (§14.1: read-only, derived from Timesheets)', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'End me' })
    const done = await adapter.tasks.setStatus(t.name, 'Completed')
    expect(done.act_end_date).toBeNull()
  })

  it('reopen (→ Open) clears completed_on / completed_by but keeps the progress', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Again', assignees: [ARUN] })
    await adapter.tasks.setStatus(t.name, 'Completed')
    const reopened = await adapter.tasks.setStatus(t.name, 'Open')
    expect(reopened).toMatchObject({ status: 'Open', completed_on: null, completed_by: null, progress: 100, assignees: [] })
  })

  it('Cancelled also empties _assign (ToDos cancelled)', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Drop', assignees: [ARUN] })
    const cancelled = await adapter.tasks.setStatus(t.name, 'Cancelled')
    expect(cancelled.assignees).toEqual([])
    expect((await adapter.tasks.get(t.name)).assignments[0]!.status).toBe('Cancelled')
    expect((await adapter.comments.list(t.name)).some((c) => isCompletionComment(c))).toBe(false)
  })

  it('members cannot change status', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Locked', assignees: [ARUN] })
    await adapter.auth.loginAs(ARUN)
    expect((await failure(adapter.tasks.setStatus(t.name, 'Working'))).isPermission).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// tasks.setDue
// ---------------------------------------------------------------------------

describe('mock tasks.setDue', () => {
  it('writes a Version entry and the "Due date moved" comment with the reason', async () => {
    const { adapter } = await asPm()
    const from = `${addDays(TODAY, 2)} 00:00:00`
    const to = `${addDays(TODAY, 6)} 00:00:00`
    const t = await adapter.tasks.create({ subject: 'Slip', exp_end_date: from })
    const moved = await adapter.tasks.setDue(t.name, to, 'Supplier lead time')
    expect(moved.exp_end_date).toBe(to)

    const versions = await adapter.tasks.versions(t.name)
    expect(versions).toHaveLength(1)
    expect(versions[0]!.changed).toEqual([['exp_end_date', from, to]])

    const comments = await adapter.comments.list(t.name)
    expect(comments).toHaveLength(1)
    expect(isDueMovedComment(comments[0]!)).toBe(true)
    expect(parseDueMovedComment(comments[0]!)).toEqual({ from: addDays(TODAY, 2), to: addDays(TODAY, 6), days: 4, by: DEMO_PM_EMAIL, reason: 'Supplier lead time' })

    const ext = extensions(t, versions, comments)
    expect(ext).toHaveLength(1)
    expect(ext[0]).toMatchObject({ source: 'version', days: 4, reason: 'Supplier lead time', by: DEMO_PM_EMAIL })
    expect(originalDue(moved, versions, comments)).toBe(addDays(TODAY, 2))
  })

  it('setting a due date for the first time writes a Version but no comment', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Undated' })
    await adapter.tasks.setDue(t.name, `${addDays(TODAY, 3)} 00:00:00`)
    expect(await adapter.tasks.versions(t.name)).toHaveLength(1)
    expect(await adapter.comments.list(t.name)).toEqual([])
  })

  it('removing the due date posts the "removed" comment', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Dated', exp_end_date: `${addDays(TODAY, 3)} 00:00:00` })
    const cleared = await adapter.tasks.setDue(t.name, null, 'Scope dropped')
    expect(cleared.exp_end_date).toBeNull()
    const [c] = await adapter.comments.list(t.name)
    expect(parseDueMovedComment(c!)).toEqual({ from: addDays(TODAY, 3), to: null, days: 0, by: DEMO_PM_EMAIL, reason: 'Scope dropped' })
  })

  it('an unchanged due date writes nothing', async () => {
    const { adapter } = await asPm()
    const due = `${addDays(TODAY, 3)} 00:00:00`
    const t = await adapter.tasks.create({ subject: 'Same', exp_end_date: due })
    await adapter.tasks.setDue(t.name, due)
    expect(await adapter.tasks.versions(t.name)).toEqual([])
    expect(await adapter.comments.list(t.name)).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// assign / unassign / dependencies / delete
// ---------------------------------------------------------------------------

describe('mock tasks.assign / unassign', () => {
  it('adds the user to _assign, opens a ToDo dated to the due date, adds a Project User row and notifies the assignee', async () => {
    const { adapter } = await asPm()
    const { project, b } = await projectWithTasks(adapter, [ARUN])
    expect((await adapter.projects.get(project.name)).memberIds).toEqual([ARUN])

    const assigned = await adapter.tasks.assign(b.name, [PRIYA])
    expect(assigned.assignees).toEqual([PRIYA])
    expect((await adapter.projects.get(project.name)).memberIds).toEqual([ARUN, PRIYA])
    const todo = (await adapter.tasks.get(b.name)).assignments[0]!
    expect(todo).toMatchObject({ user: PRIYA, status: 'Open', assigned_by: DEMO_PM_EMAIL, date: addDays(TODAY, 5) })

    await adapter.auth.loginAs(PRIYA)
    const n = (await adapter.notifications.list()).find((x) => x.document_name === b.name)
    expect(n).toMatchObject({ type: 'Assignment', from_user: DEMO_PM_EMAIL, document_type: 'Task', read: false })
    expect(n!.subject).toContain('Task B')
  })

  it('is idempotent, does not notify yourself, and refuses unknown users or closed tasks', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Mine' })
    const before = adapter.db().notifications.length
    await adapter.tasks.assign(t.name, [DEMO_PM_EMAIL])
    await adapter.tasks.assign(t.name, [DEMO_PM_EMAIL])
    expect((await adapter.tasks.get(t.name)).assignments).toHaveLength(1)
    expect(adapter.db().notifications.length).toBe(before)
    expect((await failure(adapter.tasks.assign(t.name, ['ghost@mannarubber.com']))).isValidation).toBe(true)
    await adapter.tasks.setStatus(t.name, 'Completed')
    expect((await failure(adapter.tasks.assign(t.name, [ARUN]))).isValidation).toBe(true)
  })

  it('unassign cancels the ToDo, removes the user from _assign and notifies them', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Shared', assignees: [ARUN, PRIYA] })
    const after = await adapter.tasks.unassign(t.name, ARUN)
    expect(after.assignees).toEqual([PRIYA])
    const todos = (await adapter.tasks.get(t.name)).assignments
    expect(todos.find((a) => a.user === ARUN)?.status).toBe('Cancelled')
    expect((await adapter.tasks.assignmentHistory([t.name]))[t.name]).toEqual([ARUN, PRIYA])
    await adapter.auth.loginAs(ARUN)
    expect((await adapter.notifications.list()).some((n) => n.document_name === t.name && n.subject.includes('removed'))).toBe(true)
  })
})

describe('mock tasks.setDependencies / delete', () => {
  it('replaces the dependency list, records a Version and rejects cycles', async () => {
    const { adapter } = await asPm()
    const a = await adapter.tasks.create({ subject: 'A' })
    const b = await adapter.tasks.create({ subject: 'B' })
    const c = await adapter.tasks.create({ subject: 'C' })
    expect((await adapter.tasks.setDependencies(c.name, [a.name, b.name, c.name, a.name])).dependsOn).toEqual([a.name, b.name])
    expect((await adapter.tasks.versions(c.name))[0]!.changed[0]![0]).toBe('depends_on')
    const cycle = await failure(adapter.tasks.setDependencies(a.name, [c.name]))
    expect(cycle.code).toBe('CircularReferenceError')
    expect((await failure(adapter.tasks.setDependencies(a.name, ['TASK-2026-99999']))).isNotFound).toBe(true)
  })

  it('delete removes the task and everything attached, and refuses while subtasks exist', async () => {
    const { adapter } = await asPm()
    const parent = await adapter.tasks.create({ subject: 'P', assignees: [ARUN] })
    const child = await adapter.tasks.create({ subject: 'C', parent_task: parent.name })
    await adapter.comments.add(child.name, '<p>bye</p>')
    const dependent = await adapter.tasks.create({ subject: 'D', dependsOn: [child.name] })
    expect((await failure(adapter.tasks.delete(parent.name))).isValidation).toBe(true)
    await adapter.tasks.delete(child.name)
    expect((await failure(adapter.tasks.get(child.name))).isNotFound).toBe(true)
    expect(adapter.db().comments.some((c) => c.reference_name === child.name)).toBe(false)
    expect((await adapter.tasks.get(dependent.name)).task.dependsOn).toEqual([])
    expect((await adapter.tasks.get(parent.name)).task.dependsOn).toEqual([])
    await adapter.tasks.delete(parent.name)
    expect(adapter.db().todos.some((t) => t.reference_name === parent.name)).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// comments / tags
// ---------------------------------------------------------------------------

describe('mock comments', () => {
  it('add / list / update / remove', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Talk' })
    const c = await adapter.comments.add(t.name, '<p>Hello</p>')
    expect(c).toMatchObject({ content: '<p>Hello</p>', comment_email: DEMO_PM_EMAIL, comment_by: 'Melvin Mathew', reference_name: t.name, comment_type: 'Comment' })
    expect(c.creation).toBe(`${TODAY} 10:30:00`)
    expect((await adapter.comments.list(t.name)).map((x) => x.name)).toEqual([c.name])
    const updated = await adapter.comments.update(c.name, '<p>Edited</p>')
    expect(updated.content).toBe('<p>Edited</p>')
    await adapter.comments.remove(c.name)
    expect(await adapter.comments.list(t.name)).toEqual([])
    expect((await failure(adapter.comments.remove(c.name))).isNotFound).toBe(true)
  })

  it('members can comment; mentions notify the mentioned users (never the author)', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Mention me' })
    await adapter.auth.loginAs(ARUN)
    const html = `<p>${mentionHtml({ name: PRIYA, full_name: 'Priya Nair' })} ${mentionHtml({ name: ARUN, full_name: 'Arun Krishnan' })} look</p>`
    await adapter.comments.add(t.name, html)
    expect((await adapter.notifications.list()).some((n) => n.type === 'Mention' && n.document_name === t.name)).toBe(false)
    await adapter.auth.loginAs(PRIYA)
    const n = (await adapter.notifications.list()).find((x) => x.type === 'Mention' && x.document_name === t.name)
    expect(n).toMatchObject({ from_user: ARUN, read: false })
    expect(n!.subject).toContain('Arun Krishnan')
  })

  it('rejects empty comments and strips scripts', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Clean' })
    expect((await failure(adapter.comments.add(t.name, '   '))).isValidation).toBe(true)
    const c = await adapter.comments.add(t.name, '<p onclick="x()">ok</p><script>alert(1)</script>')
    expect(c.content).toBe('<p>ok</p>')
  })

  it('only the author (or a System Manager) may edit a comment', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Owned' })
    await adapter.auth.loginAs(ARUN)
    const c = await adapter.comments.add(t.name, '<p>mine</p>')
    await adapter.auth.loginAs(DEMO_PM_EMAIL)
    expect((await failure(adapter.comments.update(c.name, '<p>hijack</p>'))).isPermission).toBe(true)
    await adapter.auth.loginAs(DEMO_ADMIN_EMAIL)
    expect((await adapter.comments.update(c.name, '<p>admin edit</p>')).content).toBe('<p>admin edit</p>')
  })

  it('members cannot delete their own comments (§14.20: only managers and System Managers see Delete)', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Owned' })
    await adapter.auth.loginAs(ARUN)
    const c = await adapter.comments.add(t.name, '<p>mine</p>')
    expect((await failure(adapter.comments.remove(c.name))).isPermission).toBe(true)
  })
})

describe('mock tags', () => {
  it('add / remove on a task, listed globally, case-insensitive removal, blanks ignored', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Tag me' })
    await adapter.tags.add(t.name, ' Welding ')
    await adapter.tags.add(t.name, 'Welding')
    await adapter.tags.add(t.name, '   ')
    expect((await adapter.tasks.get(t.name)).tags).toEqual(['Welding'])
    expect(await adapter.tags.list()).toContain('Welding')
    await adapter.tags.remove(t.name, 'welding')
    expect((await adapter.tasks.get(t.name)).tags).toEqual([])
    expect(await adapter.tags.list()).toContain('Welding') // the global tag survives
    expect((await adapter.tags.list()).every((tag, i, arr) => i === 0 || arr[i - 1]!.localeCompare(tag) <= 0)).toBe(true)
  })

  it('needs write permission', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Tag me' })
    await adapter.auth.loginAs(ARUN)
    expect((await failure(adapter.tags.add(t.name, 'x'))).isPermission).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// notifications / meetings / settings
// ---------------------------------------------------------------------------

describe('mock notifications', () => {
  it('lists only my notifications, newest first; markRead / markAllRead', async () => {
    const { adapter } = harness()
    await adapter.auth.loginAs(ARUN)
    const mine = await adapter.notifications.list()
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.every((n) => adapter.db().notifications.find((x) => x.name === n.name)!.for_user === ARUN)).toBe(true)
    for (let i = 1; i < mine.length; i++) expect(mine[i - 1]!.creation >= mine[i]!.creation).toBe(true)
    const unread = mine.filter((n) => !n.read)
    expect(unread.length).toBeGreaterThan(1)

    await adapter.notifications.markRead(unread[0]!.name)
    const after = await adapter.notifications.list()
    expect(after.find((n) => n.name === unread[0]!.name)!.read).toBe(true)
    expect(after.filter((n) => !n.read)).toHaveLength(unread.length - 1)

    await adapter.notifications.markAllRead()
    expect((await adapter.notifications.list()).every((n) => n.read)).toBe(true)
  })

  it('markRead ignores another user’s notification', async () => {
    const { adapter } = harness()
    await adapter.auth.loginAs(ARUN)
    const other = adapter.db().notifications.find((n) => n.for_user === PRIYA && !n.read)!
    await adapter.notifications.markRead(other.name)
    expect(adapter.db().notifications.find((n) => n.name === other.name)!.read).toBe(false)
  })
})

describe('mock meetings', () => {
  it('create: Open Event of category Meeting, participants = PM + project members', async () => {
    const { adapter } = await asPm()
    const p1 = projectNamed(adapter, 'Crumb Rubber Grinder Line')
    const m = await adapter.meetings.create({ subject: 'Grinder sync', starts_on: `${TODAY} 15:00:00`, project: p1 })
    expect(m).toMatchObject({ subject: 'Grinder sync', starts_on: `${TODAY} 15:00:00`, status: 'Open', project: p1, ends_on: null, owner: DEMO_PM_EMAIL })
    expect(m.name).toMatch(/^EV\d{5}$/)
    const members = (await adapter.projects.get(p1)).memberIds
    expect(m.participants).toEqual([...new Set([DEMO_PM_EMAIL, ...members])])
    expect(adapter.db().events.find((e) => e.name === m.name)).toMatchObject({ event_category: 'Meeting', event_type: 'Public', send_reminder: false })
  })

  it('create without a project invites everyone; subject and starts_on are mandatory; members cannot create', async () => {
    const { adapter } = await asPm()
    const m = await adapter.meetings.create({ subject: 'All hands', starts_on: `${TODAY} 16:00:00` })
    expect(m.participants).toHaveLength(9)
    expect((await failure(adapter.meetings.create({ subject: ' ', starts_on: `${TODAY} 16:00:00` }))).status).toBe(417)
    expect((await failure(adapter.meetings.create({ subject: 'x', starts_on: '' }))).status).toBe(417)
    await adapter.auth.loginAs(ARUN)
    expect((await failure(adapter.meetings.create({ subject: 'x', starts_on: `${TODAY} 16:00:00` }))).isPermission).toBe(true)
  })

  it('update: minutes, status and participants; get; list by range and project', async () => {
    const { adapter } = await asPm()
    const p1 = projectNamed(adapter, 'Crumb Rubber Grinder Line')
    const m = await adapter.meetings.create({ subject: 'Grinder sync', starts_on: `${TODAY} 15:00:00`, project: p1 })
    const updated = await adapter.meetings.update(m.name, { status: 'Completed', description: '<p>Minutes</p>', participants: [DEMO_PM_EMAIL, ARUN, ARUN] })
    expect(updated).toMatchObject({ status: 'Completed', description: '<p>Minutes</p>', participants: [DEMO_PM_EMAIL, ARUN] })
    expect(await adapter.meetings.get(m.name)).toEqual(updated)

    const today = await adapter.meetings.list({ from: TODAY, to: TODAY })
    expect(today.map((x) => x.name)).toContain(m.name)
    expect(today.some((x) => x.project === null && x.status === 'Open')).toBe(true) // the seeded stand-up
    for (let i = 1; i < today.length; i++) expect(today[i - 1]!.starts_on <= today[i]!.starts_on).toBe(true)
    expect((await adapter.meetings.list({ from: TODAY, to: TODAY, project: p1 })).map((x) => x.name)).toEqual([m.name])
    expect(await adapter.meetings.list({ from: addDays(TODAY, 30), to: addDays(TODAY, 60) })).toEqual([])
    expect((await failure(adapter.meetings.get('EV99999'))).isNotFound).toBe(true)
  })
})

describe('mock settings', () => {
  it('get/set round-trip per user, null when unset, copies on the way out', async () => {
    const { adapter } = await asPm()
    expect(await adapter.settings.get('view:everything')).toBeNull()
    const value = { groupBy: 'assignee', columns: ['a', 'b'] }
    await adapter.settings.set('view:everything', value)
    const back = await adapter.settings.get<typeof value>('view:everything')
    expect(back).toEqual(value)
    expect(back).not.toBe(value)
    back!.columns.push('c')
    expect((await adapter.settings.get<typeof value>('view:everything'))!.columns).toEqual(['a', 'b'])

    await adapter.auth.loginAs(ARUN)
    expect(await adapter.settings.get('view:everything')).toBeNull()
    await adapter.settings.set('view:everything', 'mine')
    await adapter.auth.loginAs(DEMO_PM_EMAIL)
    expect(await adapter.settings.get('view:everything')).toEqual(value)
  })
})

// ---------------------------------------------------------------------------
// projects
// ---------------------------------------------------------------------------

describe('mock projects', () => {
  it('create / get / list / setMembers / delete', async () => {
    const { adapter } = await asPm()
    const p = await adapter.projects.create({ project_name: 'Dryer upgrade', project_type: 'Engineering', users: [ARUN, ARUN, 'ghost@x'] })
    expect(p).toMatchObject({ project_name: 'Dryer upgrade', status: 'Open', percent_complete: 0, percent_complete_method: 'Task Completion', memberIds: [ARUN] })
    expect(p.name).toMatch(/^PROJ-\d{4}$/)
    expect((await adapter.projects.list())[0]!.name).toBe(p.name)
    expect((await adapter.projects.list({ type: 'Engineering' })).some((x) => x.name === p.name)).toBe(true)
    expect((await adapter.projects.list({ status: ['Completed'] })).some((x) => x.name === p.name)).toBe(false)
    expect((await adapter.projects.setMembers(p.name, [PRIYA, VIJAY])).memberIds).toEqual([PRIYA, VIJAY])
    expect((await failure(adapter.projects.create({ project_name: 'dryer upgrade' }))).status).toBe(409)
    await adapter.projects.delete(p.name)
    expect((await failure(adapter.projects.get(p.name))).isNotFound).toBe(true)
  })

  it('cannot delete a project that still has tasks', async () => {
    const { adapter } = await asPm()
    const { project, a } = await projectWithTasks(adapter)
    const err = await failure(adapter.projects.delete(project.name))
    expect(err.code).toBe('LinkExistsError')
    expect(err.ref).toBe(a.name)
  })

  it('percent_complete and status are recomputed as tasks complete (Task Completion, §14.4)', async () => {
    const { adapter } = await asPm()
    const { project, a, b } = await projectWithTasks(adapter)
    expect((await adapter.projects.get(project.name)).percent_complete).toBe(0)

    await adapter.tasks.setStatus(a.name, 'Completed')
    expect(await adapter.projects.get(project.name)).toMatchObject({ percent_complete: 50, status: 'Open' })

    await adapter.tasks.setStatus(b.name, 'Cancelled')
    expect(await adapter.projects.get(project.name)).toMatchObject({ percent_complete: 100, status: 'Completed' })

    await adapter.tasks.setStatus(a.name, 'Open')
    expect(await adapter.projects.get(project.name)).toMatchObject({ percent_complete: 50, status: 'Open' })

    const c = await adapter.tasks.create({ subject: 'Task C', project: project.name })
    expect((await adapter.projects.get(project.name)).percent_complete).toBe(33.33)
    await adapter.tasks.delete(c.name)
    expect((await adapter.projects.get(project.name)).percent_complete).toBe(50)
  })

  it('refuses status=Completed while tasks are open; On hold sticks', async () => {
    const { adapter } = await asPm()
    const { project, a, b } = await projectWithTasks(adapter)
    // one of the two tasks done → Task Completion = 50% (with both still open it would be 0%)
    await adapter.tasks.setStatus(a.name, 'Completed')
    const err = await failure(adapter.projects.update(project.name, { status: 'Completed' }))
    expect(err.isValidation).toBe(true)
    expect(err.message).toContain('50%')
    expect((await adapter.projects.get(project.name)).status).toBe('Open')

    expect((await adapter.projects.update(project.name, { status: 'On hold' })).status).toBe('On hold')
    await adapter.tasks.setStatus(b.name, 'Completed')
    expect(await adapter.projects.get(project.name)).toMatchObject({ percent_complete: 100, status: 'On hold' })
    expect((await adapter.projects.update(project.name, { status: 'Open' })).status).toBe('Completed') // derived again
  })

  it('a project with no tasks can be completed manually; Manual percent is validated', async () => {
    const { adapter } = await asPm()
    const p = await adapter.projects.create({ project_name: 'Empty' })
    expect(await adapter.projects.update(p.name, { status: 'Completed' })).toMatchObject({ status: 'Completed', percent_complete: 100, percent_complete_method: 'Manual' })
    const m = await adapter.projects.create({ project_name: 'Manual', percent_complete_method: 'Manual', percent_complete: 40 })
    expect(m.percent_complete).toBe(40)
    expect((await failure(adapter.projects.update(m.name, { percent_complete: 101 }))).isValidation).toBe(true)
    expect((await adapter.projects.update(m.name, { percent_complete: 60 })).percent_complete).toBe(60)
  })

  it('records a Version for project field changes and validates the date order', async () => {
    const { adapter } = await asPm()
    const p = await adapter.projects.create({ project_name: 'Dated', expected_start_date: TODAY, expected_end_date: addDays(TODAY, 10) })
    await adapter.projects.update(p.name, { priority: 'High' })
    expect(adapter.db().versions.some((v) => v.ref_doctype === 'Project' && v.docname === p.name && v.changed.some((c) => c[0] === 'priority'))).toBe(true)
    expect((await failure(adapter.projects.update(p.name, { expected_end_date: addDays(TODAY, -1) }))).isValidation).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Overdue scheduler
// ---------------------------------------------------------------------------

describe('mock overdue flip (nightly scheduler)', () => {
  it('flips past-due open tasks to Overdue once a day; closed tasks and future reviews are untouched', async () => {
    const h = await asPm()
    const { adapter } = h
    const dueToday = await adapter.tasks.create({ subject: 'Due today', exp_end_date: `${TODAY} 17:00:00` })
    const working = await adapter.tasks.create({ subject: 'Working', status: 'Working', exp_end_date: `${TODAY} 00:00:00` })
    const review = await adapter.tasks.create({ subject: 'In review', status: 'Pending Review', exp_end_date: `${TODAY} 00:00:00`, review_date: addDays(TODAY, 5) })
    const done = await adapter.tasks.create({ subject: 'Done', exp_end_date: `${TODAY} 00:00:00` })
    await adapter.tasks.setStatus(done.name, 'Completed')
    const future = await adapter.tasks.create({ subject: 'Future', exp_end_date: `${addDays(TODAY, 1)} 00:00:00` })

    expect((await adapter.tasks.get(dueToday.name)).task.status).toBe('Open')

    h.advanceDays(1)
    await adapter.tasks.list({})
    expect((await adapter.tasks.get(dueToday.name)).task.status).toBe('Overdue')
    expect((await adapter.tasks.get(working.name)).task.status).toBe('Overdue')
    expect((await adapter.tasks.get(review.name)).task.status).toBe('Pending Review')
    expect((await adapter.tasks.get(done.name)).task.status).toBe('Completed')
    expect((await adapter.tasks.get(future.name)).task.status).toBe('Open')
    expect(await adapter.tasks.versions(dueToday.name)).toEqual([]) // db_set: no Version, modified untouched
    expect((await adapter.tasks.get(dueToday.name)).task.modified).toBe(dueToday.modified)
  })

  it('runs on construction against the seed', () => {
    const { adapter } = harness()
    const db = adapter.db()
    expect(dateOnly(db.lastOverdueFlip)).toBe(TODAY)
    const stale = db.tasks.filter((t) => t.status === 'Open' && t.exp_end_date && dateOnly(t.exp_end_date)! < TODAY)
    expect(stale).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// time / follow / search / persistence
// ---------------------------------------------------------------------------

describe('mock time, follow and search', () => {
  it('time.add appends to today’s draft timesheet of the user; members log only their own time', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Logged', project: projectNamed(adapter, 'Autoclave Rebuild') })
    const e1 = await adapter.time.add({ task: t.name, hours: 1.5 })
    const e2 = await adapter.time.add({ task: t.name, hours: 2, description: 'More' })
    expect(e1).toMatchObject({ task: t.name, project: t.project, hours: 1.5, user: DEMO_PM_EMAIL, date: TODAY, docstatus: 0 })
    expect(e2.name).toBe(e1.name) // same draft timesheet
    expect(e2.row).not.toBe(e1.row)
    expect((await adapter.time.list({ task: t.name })).map((e) => e.hours)).toEqual([1.5, 2])
    expect((await failure(adapter.time.add({ task: t.name, hours: 0 }))).isValidation).toBe(true)
    await adapter.time.remove(e1.row)
    expect(await adapter.time.list({ task: t.name })).toHaveLength(1)

    await adapter.auth.loginAs(ARUN)
    expect((await failure(adapter.time.add({ task: t.name, hours: 1, user: PRIYA }))).isPermission).toBe(true)
    expect((await adapter.time.add({ task: t.name, hours: 1 })).user).toBe(ARUN)
    expect((await failure(adapter.time.remove(e2.row))).isPermission).toBe(true)
  })

  it('follow is per user', async () => {
    const { adapter } = await asPm()
    const t = await adapter.tasks.create({ subject: 'Watch' })
    expect(await adapter.follow.is(t.name)).toBe(false)
    await adapter.follow.set(t.name, true)
    expect(await adapter.follow.is(t.name)).toBe(true)
    expect((await adapter.tasks.get(t.name)).isFollowed).toBe(true)
    await adapter.auth.loginAs(ARUN)
    expect(await adapter.follow.is(t.name)).toBe(false)
  })

  it('search finds tasks, projects, spaces and users', async () => {
    const { adapter } = await asPm()
    const hits = await adapter.search('grinder')
    expect(hits.some((h) => h.kind === 'task')).toBe(true)
    expect(hits.some((h) => h.kind === 'project' && h.title === 'Crumb Rubber Grinder Line')).toBe(true)
    expect((await adapter.search('engineering')).some((h) => h.kind === 'space')).toBe(true)
    expect((await adapter.search('priya')).some((h) => h.kind === 'user' && h.name === PRIYA)).toBe(true)
    expect(await adapter.search('   ')).toEqual([])
  })
})

describe('mock persistence and reset', () => {
  it('changes survive a new adapter over the same storage; reset rebuilds the seed', async () => {
    const storage = memoryStorage()
    const first = harness(storage)
    await first.adapter.auth.loginAs(DEMO_PM_EMAIL)
    const t = await first.adapter.tasks.create({ subject: 'Persisted' })

    const second = harness(storage)
    await second.adapter.auth.restore()
    expect((await second.adapter.tasks.get(t.name)).task.subject).toBe('Persisted')

    await second.adapter.reset()
    expect((await failure(second.adapter.tasks.get(t.name))).isNotFound).toBe(true)
    expect(await second.adapter.users.me()).toMatchObject({ name: DEMO_PM_EMAIL }) // session kept
    expect(second.adapter.db().tasks.length).toBe(buildSeed(TODAY).tasks.length)
  })

  it('a stale or corrupt blob is ignored', async () => {
    const storage = memoryStorage()
    storage.setItem(DB_KEY, '{not json')
    const a = harness(storage)
    expect(a.adapter.db().tasks.length).toBeGreaterThan(60)
    storage.setItem(DB_KEY, JSON.stringify({ version: 1, tasks: [], users: [] }))
    const b = harness(storage)
    expect(b.adapter.db().tasks.length).toBeGreaterThan(60)
  })
})
