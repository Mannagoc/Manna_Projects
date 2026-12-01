import { describe, expect, it } from 'vitest'
import { DEFAULT_CAPACITY_HOURS } from '@/domain/constants'
import { UNASSIGNED_USER } from '@/domain/workload'
import { TODAY, USERS, makeTask } from '@/test/fixtures'
import { capacityStorageKey, clampCapacity, windowFrom, workloadUsers } from '../workloadModel'

describe('workload model: capacity', () => {
  it('clamps and rounds to half hours, defaulting on garbage', () => {
    expect(clampCapacity(6.26)).toBe(6.5)
    expect(clampCapacity(0)).toBe(DEFAULT_CAPACITY_HOURS)
    expect(clampCapacity('abc')).toBe(DEFAULT_CAPACITY_HOURS)
    expect(clampCapacity(99)).toBe(24)
    expect(clampCapacity(0.2)).toBe(1)
  })
  it('scopes the storage key', () => {
    expect(capacityStorageKey('PROJ-0001')).toBe('manna-projects.workload.capacity.PROJ-0001')
  })
})

describe('workload model: window', () => {
  it('starts on the Monday of the anchor week and spans 14 days', () => {
    expect(windowFrom(TODAY)).toEqual({ from: '2026-10-12', to: '2026-10-25' })
  })
})

describe('workload model: users', () => {
  const nameOf = (id: string) => ({ [USERS.arun]: 'Arun', [USERS.priya]: 'Priya', [USERS.vijay]: 'Vijay' })[id] ?? id
  it('lists members first, then other assignees by name, then the unassigned bucket', () => {
    const tasks = [
      makeTask({ assignees: [USERS.vijay] }),
      makeTask({ assignees: [USERS.priya, USERS.arun] }),
      makeTask({ assignees: [] }),
      makeTask({ assignees: [USERS.sneha], status: 'Completed' }),
    ]
    expect(workloadUsers(tasks, [USERS.pm, USERS.priya], nameOf)).toEqual([USERS.pm, USERS.priya, USERS.arun, USERS.vijay, UNASSIGNED_USER])
  })
  it('omits the unassigned bucket when every open task is assigned', () => {
    expect(workloadUsers([makeTask({ assignees: [USERS.arun] })], [], nameOf)).toEqual([USERS.arun])
  })
})
