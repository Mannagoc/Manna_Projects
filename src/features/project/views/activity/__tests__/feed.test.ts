import { describe, expect, it } from 'vitest'
import type { Comment, VersionEntry } from '@/domain/types'
import { completionComment, dueMovedComment } from '@/domain/comments'
import { TODAY, USERS, dt, makeTask } from '@/test/fixtures'
import { applyFeedFilters, buildFeed, commentEvents, dayLabel, fieldLabel, filterOf, formatVersionValue, groupByDay, relativeTime, taskEvents, versionEvents } from '../feed'

const nameOf = (id: string) => (id === USERS.pm ? 'Melvin Mathew' : id === USERS.arun ? 'Arun Krishnan' : id)

function comment(name: string, content: string, creation: string, overrides: Partial<Comment> = {}): Comment {
  return { name, content, comment_email: USERS.pm, comment_by: 'Melvin Mathew', creation, modified: creation, reference_doctype: 'Task', reference_name: 'T', comment_type: 'Comment', ...overrides }
}

describe('feed: labels', () => {
  it('maps fields and values to display text', () => {
    expect(fieldLabel('exp_end_date')).toBe('Due date')
    expect(fieldLabel('some_custom_field')).toBe('Some custom field')
    expect(formatVersionValue('status', 'Working')).toBe('In Progress')
    expect(formatVersionValue('priority', 'Medium')).toBe('Normal')
    expect(formatVersionValue('exp_end_date', '')).toBe('none')
    expect(formatVersionValue('is_milestone', 1)).toBe('yes')
    expect(formatVersionValue('description', '<p>Hello <b>world</b></p>')).toBe('Hello world')
  })
  it('assigns kinds to filter chips', () => {
    expect(filterOf('comment')).toBe('comments')
    expect(filterOf('meeting_note')).toBe('comments')
    expect(filterOf('created')).toBe('status')
    expect(filterOf('completion')).toBe('status')
    expect(filterOf('due_moved')).toBe('changes')
    expect(filterOf('change')).toBe('changes')
  })
})

describe('feed: version events', () => {
  const task = makeTask({ name: 'T' })
  it('flags status changes and lists every field change', () => {
    const versions: VersionEntry[] = [
      { name: 'v1', owner: USERS.pm, creation: dt(TODAY, '10:00:00'), docname: 'T', changed: [['status', 'Open', 'Working'], ['priority', 'Low', 'High']] },
      { name: 'v2', owner: USERS.pm, creation: dt(TODAY, '11:00:00'), docname: 'T', changed: [['exp_end_date', '14-10-2026', '16-10-2026']] },
      { name: 'v3', owner: USERS.pm, creation: dt(TODAY, '12:00:00'), docname: 'T', changed: [['modified', 'a', 'b']] },
    ]
    const events = versionEvents(task, versions)
    expect(events).toHaveLength(2)
    expect(events[0]?.kind).toBe('status')
    expect(events[0]?.summary).toBe('changed the status to In Progress and updated Priority')
    expect(events[0]?.detail).toBe('Status: To Do → In Progress · Priority: Low → High')
    expect(events[1]?.kind).toBe('change')
    expect(events[1]?.summary).toBe('updated Due date')
  })
})

describe('feed: comment events', () => {
  const task = makeTask({ name: 'T' })
  it('recognises the structured comments', () => {
    const events = commentEvents(
      task,
      [
        comment('c1', '<p>Looks good</p>', dt(TODAY, '09:00:00')),
        comment('c2', completionComment([{ name: USERS.arun, full_name: 'Arun Krishnan' }], '2026-10-13', 2), dt(TODAY, '09:30:00')),
        comment('c3', dueMovedComment('2026-10-10', '2026-10-13', { name: USERS.pm, full_name: 'Melvin Mathew' }, 'Vendor delay'), dt(TODAY, '09:45:00')),
      ],
      nameOf,
    )
    expect(events.map((e) => e.kind)).toEqual(['comment', 'completion', 'due_moved'])
    expect(events[0]?.html).toBe('<p>Looks good</p>')
    expect(events[1]?.detail).toBe('By Arun Krishnan on 13 Oct 2026 — 2 days late')
    expect(events[2]?.detail).toBe('10 Oct 2026 → 13 Oct 2026 (+3 days) — Vendor delay')
    expect(events[2]?.actor).toBe(USERS.pm)
  })
})

describe('feed: task lifecycle events', () => {
  it('derives created / completed / modified, skipping what richer sources cover', () => {
    const done = makeTask({ name: 'T', status: 'Completed', completed_on: '2026-10-12', completed_by: USERS.arun, modified: dt('2026-10-12', '16:00:00'), owner: USERS.pm, creation: dt('2026-10-01', '09:00:00') })
    const plain = taskEvents(done, { hasVersions: false, hasCompletionComment: false, history: [USERS.arun], nameOf })
    expect(plain.map((e) => e.kind)).toEqual(['created', 'completed'])
    expect(plain[0]?.detail).toBe('Assigned to Arun Krishnan')
    expect(plain[1]?.at).toBe(dt('2026-10-12', '16:00:00'))
    expect(taskEvents(done, { hasVersions: false, hasCompletionComment: true }).map((e) => e.kind)).toEqual(['created'])

    const edited = makeTask({ name: 'E', creation: dt('2026-10-01', '09:00:00'), modified: dt('2026-10-03', '09:00:00') })
    expect(taskEvents(edited, { hasVersions: false, hasCompletionComment: false }).map((e) => e.kind)).toEqual(['created', 'modified'])
    expect(taskEvents(edited, { hasVersions: true, hasCompletionComment: false }).map((e) => e.kind)).toEqual(['created'])
  })
})

describe('feed: build, filter, group', () => {
  const a = makeTask({ name: 'A', creation: dt('2026-10-13', '09:00:00'), modified: dt('2026-10-13', '09:00:00'), owner: USERS.pm })
  const b = makeTask({ name: 'B', creation: dt('2026-10-14', '08:00:00'), modified: dt('2026-10-14', '08:00:00'), owner: USERS.arun })
  const comments = { A: [comment('c1', '<p>Hi</p>', dt('2026-10-14', '10:00:00'), { comment_email: USERS.arun, comment_by: 'Arun Krishnan' })] }

  it('sorts newest first and groups by day', () => {
    const feed = buildFeed([a, b], { comments, nameOf })
    expect(feed.map((e) => e.id)).toEqual(['comment:c1', 'created:B', 'created:A'])
    const days = groupByDay(feed, TODAY)
    expect(days.map((d) => [d.label, d.events.length])).toEqual([
      ['Today', 2],
      ['Yesterday', 1],
    ])
  })
  it('applies the chip and person filters', () => {
    const feed = buildFeed([a, b], { comments, nameOf })
    expect(applyFeedFilters(feed, 'comments', null).map((e) => e.id)).toEqual(['comment:c1'])
    expect(applyFeedFilters(feed, 'status', USERS.pm).map((e) => e.id)).toEqual(['created:A'])
    expect(applyFeedFilters(feed, 'all', USERS.arun)).toHaveLength(2)
  })
  it('labels days', () => {
    expect(dayLabel('2026-10-14', TODAY)).toBe('Today')
    expect(dayLabel('2026-10-13', TODAY)).toBe('Yesterday')
    expect(dayLabel('2026-10-05', TODAY)).toBe('Monday, 5 Oct')
    expect(dayLabel('2025-12-25', TODAY)).toBe('Thursday, 25 Dec 2025')
  })
})

describe('feed: relativeTime', () => {
  const now = new Date(2026, 9, 14, 12, 0, 0)
  it('formats the usual steps', () => {
    expect(relativeTime(dt('2026-10-14', '11:59:30'), now)).toBe('just now')
    expect(relativeTime(dt('2026-10-14', '11:35:00'), now)).toBe('25m ago')
    expect(relativeTime(dt('2026-10-14', '08:00:00'), now)).toBe('4h ago')
    expect(relativeTime(dt('2026-10-13', '08:00:00'), now)).toBe('yesterday')
    expect(relativeTime(dt('2026-10-10', '08:00:00'), now)).toBe('4d ago')
    expect(relativeTime(dt('2026-09-01', '08:00:00'), now)).toBe('1 Sep')
    expect(relativeTime(dt('2025-09-01', '08:00:00'), now)).toBe('1 Sep 2025')
    expect(relativeTime('', now)).toBe('')
  })
})
