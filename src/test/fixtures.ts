/**
 * Shared test builders. Every record is a complete domain object with sane
 * defaults so a test only spells out what it cares about.
 *
 * `TODAY` is fixed to a Wednesday (2026-10-14) so week-based assertions
 * (Mon 12 → Sun 18) are deterministic. Pass it as the `today` argument of the
 * domain helpers instead of relying on the real clock.
 */
import type {
  AppUser,
  Comment,
  CommentType,
  Meeting,
  Project,
  Task,
  TimeEntry,
  VersionChange,
  VersionEntry,
} from '@/domain/types'

/** Wednesday. Week (Mon–Sun): 2026-10-12 … 2026-10-18. */
export const TODAY = '2026-10-14'
export const YESTERDAY = '2026-10-13'
export const TOMORROW = '2026-10-15'

export const USERS = {
  pm: 'melvinmathew@mannarubber.com',
  admin: 'mail@mannarubber.com',
  arun: 'arun.krishnan@mannarubber.com',
  priya: 'priya.nair@mannarubber.com',
  vijay: 'vijay.kumar@mannarubber.com',
  sneha: 'sneha.pillai@mannarubber.com',
} as const

export const FULL_NAMES: Record<string, string> = {
  [USERS.pm]: 'Melvin Mathew',
  [USERS.admin]: 'Eldhose Alias',
  [USERS.arun]: 'Arun Krishnan',
  [USERS.priya]: 'Priya Nair',
  [USERS.vijay]: 'Vijay Kumar',
  [USERS.sneha]: 'Sneha Pillai',
}

let seq = 0

/** Reset the name counter (call in `beforeEach` when names must be predictable). */
export function resetFixtureSeq(): void {
  seq = 0
}

function next(prefix: string, width = 5): string {
  seq += 1
  return `${prefix}${String(seq).padStart(width, '0')}`
}

/** `YYYY-MM-DD` + optional `HH:mm:ss` → Datetime string. */
export function dt(date: string, time = '00:00:00'): string {
  return `${date} ${time}`
}

export function makeUser(name: string, full_name?: string, overrides: Partial<AppUser> = {}): AppUser {
  return { name, full_name: full_name ?? FULL_NAMES[name] ?? name, user_image: null, enabled: true, ...overrides }
}

export function makeTask(overrides: Partial<Task> = {}): Task {
  const name = overrides.name ?? next('TASK-2026-')
  return {
    name,
    owner: USERS.pm,
    creation: dt('2026-10-01', '09:00:00'),
    modified: dt('2026-10-01', '09:00:00'),
    modified_by: USERS.pm,
    subject: `Task ${name}`,
    project: null,
    status: 'Open',
    priority: 'Medium',
    description: null,
    parent_task: null,
    is_group: false,
    is_milestone: false,
    exp_start_date: null,
    exp_end_date: null,
    expected_time: 0,
    progress: 0,
    completed_on: null,
    completed_by: null,
    review_date: null,
    closing_date: null,
    act_start_date: null,
    act_end_date: null,
    type: null,
    color: null,
    task_weight: 0,
    company: null,
    department: null,
    actual_time: 0,
    is_template: false,
    assignees: [],
    tags: [],
    dependsOn: [],
    ...overrides,
  }
}

/** A Completed task: `_assign` already cleared (ERPNext semantics), progress 100. */
export function makeCompletedTask(due: string | null, completedOn: string, overrides: Partial<Task> = {}): Task {
  return makeTask({
    status: 'Completed',
    exp_end_date: due ? dt(due) : null,
    completed_on: completedOn,
    modified: dt(completedOn, '17:30:00'),
    progress: 100,
    assignees: [],
    ...overrides,
  })
}

export function makeProject(overrides: Partial<Project> = {}): Project {
  const name = overrides.name ?? next('PROJ-', 4)
  const users = overrides.users ?? []
  return {
    name,
    owner: USERS.pm,
    creation: dt('2026-09-01', '09:00:00'),
    modified: dt('2026-09-01', '09:00:00'),
    project_name: `Project ${name}`,
    status: 'Open',
    project_type: 'Engineering',
    priority: 'Medium',
    percent_complete_method: 'Task Completion',
    is_active: 'Yes',
    expected_start_date: null,
    expected_end_date: null,
    percent_complete: 0,
    notes: null,
    company: null,
    department: null,
    actual_start_date: null,
    actual_end_date: null,
    actual_time: 0,
    users,
    memberIds: overrides.memberIds ?? users.map((u) => u.user),
    ...overrides,
  }
}

export function makeVersion(docname: string, changed: VersionChange[], overrides: Partial<VersionEntry> = {}): VersionEntry {
  return {
    name: next('v', 9),
    owner: USERS.pm,
    creation: dt('2026-10-01', '11:00:00'),
    docname,
    changed,
    ...overrides,
  }
}

/** A Version entry recording a due-date move (`exp_end_date` old → new). */
export function makeDueMoveVersion(
  docname: string,
  from: string | null,
  to: string | null,
  creation: string,
  owner: string = USERS.pm,
): VersionEntry {
  return makeVersion(docname, [['exp_end_date', from, to]], { creation, owner })
}

export function makeComment(reference_name: string, content: string, overrides: Partial<Comment> = {}): Comment {
  const creation = overrides.creation ?? dt('2026-10-01', '12:00:00')
  const email = overrides.comment_email ?? USERS.pm
  return {
    name: next('c', 9),
    content,
    comment_email: email,
    comment_by: FULL_NAMES[email] ?? email,
    creation,
    modified: creation,
    reference_doctype: 'Task',
    reference_name,
    comment_type: 'Comment' satisfies CommentType,
    ...overrides,
  }
}

export function makeTimeEntry(overrides: Partial<TimeEntry> = {}): TimeEntry {
  const date = overrides.date ?? TODAY
  return {
    name: next('TS-2026-'),
    row: next('r', 9),
    task: null,
    project: null,
    hours: 1,
    from_time: dt(date, '09:00:00'),
    to_time: dt(date, '10:00:00'),
    description: null,
    user: USERS.arun,
    employee: null,
    date,
    activity_type: null,
    docstatus: 0,
    ...overrides,
  }
}

export function makeMeeting(overrides: Partial<Meeting> = {}): Meeting {
  return {
    name: next('EV'),
    subject: 'Daily work meeting',
    starts_on: dt(TODAY, '09:30:00'),
    ends_on: dt(TODAY, '10:00:00'),
    status: 'Open',
    description: null,
    project: null,
    participants: [],
    ...overrides,
  }
}

/** Fisher–Yates with a fixed seed (for "sort is deterministic regardless of input order" checks). */
export function shuffle<T>(items: T[], seed = 7): T[] {
  const out = [...items]
  let s = seed
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280
    const j = Math.floor((s / 233280) * (i + 1))
    const tmp = out[i]!
    out[i] = out[j]!
    out[j] = tmp
  }
  return out
}
