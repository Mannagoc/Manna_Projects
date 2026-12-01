import { describe, expect, it } from 'vitest'
import type { AppUser, Project, Task } from '@/domain/types'
import { buildMembers, meetingSubject, sectionsFor } from '../meetingModel'

let seq = 0
function task(partial: Partial<Task> & { subject: string }): Task {
  seq += 1
  return {
    name: `TASK-${seq}`,
    project: 'PROJ-0001',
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
    owner: 'pm@x.com',
    creation: '2026-10-01 09:00:00',
    modified: '2026-10-20 09:00:00',
    modified_by: 'pm@x.com',
    actual_time: 0,
    is_template: false,
    assignees: [],
    tags: [],
    dependsOn: [],
    ...partial,
  }
}

const DATE = '2026-10-21'
const SINCE = '2026-10-20'

describe('sectionsFor', () => {
  it('buckets one member’s tasks and keeps completed work since the last meeting', () => {
    const tasks = [
      task({ subject: 'late', assignees: ['a@x.com'], exp_end_date: '2026-10-19 00:00:00' }),
      task({ subject: 'today', assignees: ['a@x.com'], exp_end_date: '2026-10-21 00:00:00', status: 'Working' }),
      task({ subject: 'working', assignees: ['a@x.com'], exp_end_date: '2026-10-25 00:00:00', status: 'Working' }),
      task({ subject: 'later', assignees: ['a@x.com'], exp_end_date: '2026-10-28 00:00:00' }),
      task({ subject: 'unscheduled', assignees: ['a@x.com'] }),
      task({ subject: 'done yesterday', assignees: ['a@x.com'], status: 'Completed', completed_on: '2026-10-20' }),
      task({ subject: 'done long ago', assignees: ['a@x.com'], status: 'Completed', completed_on: '2026-10-01' }),
      task({ subject: 'someone else', assignees: ['b@x.com'], exp_end_date: '2026-10-19 00:00:00' }),
    ]
    const s = sectionsFor(tasks, 'a@x.com', DATE, SINCE)
    expect(s.overdue.map((t) => t.subject)).toEqual(['late'])
    expect(s.today.map((t) => t.subject)).toEqual(['today'])
    expect(s.working.map((t) => t.subject)).toEqual(['working'])
    expect(s.upcoming.map((t) => t.subject)).toEqual(['later', 'unscheduled'])
    expect(s.done.map((t) => t.subject)).toEqual(['done yesterday'])
  })

  it('treats null as the unassigned bucket', () => {
    const tasks = [task({ subject: 'nobody' }), task({ subject: 'mine', assignees: ['a@x.com'] })]
    expect(sectionsFor(tasks, null, DATE, SINCE).upcoming.map((t) => t.subject)).toEqual(['nobody'])
  })
})

describe('buildMembers', () => {
  it('lists project members and assignees, most overdue first, with an Unassigned row', () => {
    const users = new Map<string, AppUser>([
      ['a@x.com', { name: 'a@x.com', full_name: 'Anu', user_image: null, enabled: true }],
      ['b@x.com', { name: 'b@x.com', full_name: 'Babu', user_image: null, enabled: true }],
    ])
    const project = { name: 'PROJ-0001', memberIds: ['c@x.com'], users: [{ user: 'c@x.com', full_name: 'Chacko', email: 'c@x.com', image: null }] } as unknown as Project
    const tasks = [
      task({ subject: 'a late', assignees: ['a@x.com'], exp_end_date: '2026-10-01 00:00:00' }),
      task({ subject: 'b open', assignees: ['b@x.com'] }),
      task({ subject: 'b open 2', assignees: ['b@x.com'] }),
      task({ subject: 'orphan' }),
    ]
    const rows = buildMembers(tasks, project, users, DATE, SINCE)
    expect(rows.map((r) => [r.id, r.label, r.open, r.overdue])).toEqual([
      ['a@x.com', 'Anu', 1, 1],
      ['b@x.com', 'Babu', 2, 0],
      ['c@x.com', 'Chacko', 0, 0],
      [null, 'Unassigned', 1, 0],
    ])
  })
})

describe('meetingSubject', () => {
  it('names the Event after the scope and date', () => {
    expect(meetingSubject('All projects', '2026-10-21')).toBe('Daily meeting · All projects · 21 Oct 2026')
  })
})
