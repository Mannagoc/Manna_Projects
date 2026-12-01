/**
 * Meeting model — pure helpers for the daily meeting page: group one member's
 * tasks into the meeting sections, build the member rail with counts and
 * name the Event. Unit-tested; the page only renders what these return.
 */
import type { AppUser, Project, Task } from '@/domain/types'
import { isClosedStatus } from '@/domain/constants'
import { dateOnly, formatDate } from '@/domain/dates'
import { isOverdue } from '@/domain/deadlines'
import { sortTasks } from '@/domain/views'

export type SectionKey = 'overdue' | 'today' | 'working' | 'upcoming' | 'done'

export interface Member {
  /** User id, or null for the "Unassigned" row. */
  id: string | null
  label: string
  image: string | null
  open: number
  overdue: number
  done: number
}

export interface Sections {
  overdue: Task[]
  today: Task[]
  working: Task[]
  upcoming: Task[]
  done: Task[]
}

export function tasksOf(tasks: Task[], user: string | null): Task[] {
  return user ? tasks.filter((t) => t.assignees.includes(user)) : tasks.filter((t) => t.assignees.length === 0)
}

/** The date a task counts as completed on (`completed_on`, else the day it was last modified). */
export function completedOn(task: Task): string | null {
  return task.completed_on ?? dateOnly(task.modified)
}

/** Group one member's tasks into Overdue · Due today · In progress · Upcoming · Completed since `since`. */
export function sectionsFor(tasks: Task[], user: string | null, date: string, since: string): Sections {
  const mine = tasksOf(tasks, user)
  const open = mine.filter((t) => !isClosedStatus(t.status))
  const overdue = open.filter((t) => isOverdue(t, date))
  const dueToday = open.filter((t) => !overdue.includes(t) && dateOnly(t.exp_end_date) === date)
  const inProgress = open.filter((t) => !overdue.includes(t) && !dueToday.includes(t) && (t.status === 'Working' || t.status === 'Pending Review'))
  const upcoming = open.filter((t) => !overdue.includes(t) && !dueToday.includes(t) && !inProgress.includes(t))
  const done = mine.filter((t) => t.status === 'Completed' && (completedOn(t) ?? '') >= since)
  return {
    overdue: sortTasks(overdue, 'due'),
    today: sortTasks(dueToday, 'priority'),
    working: sortTasks(inProgress, 'due'),
    upcoming: sortTasks(upcoming, 'due'),
    done: sortTasks(done, 'modified', 'desc'),
  }
}

export function openCount(s: Sections): number {
  return s.overdue.length + s.today.length + s.working.length + s.upcoming.length
}

/** Members = project members ∪ assignees of the tasks in scope, most overdue first, plus an Unassigned row when needed. */
export function buildMembers(tasks: Task[], project: Project | null, users: Map<string, AppUser>, date: string, since: string): Member[] {
  const ids = new Set<string>()
  for (const u of project?.memberIds ?? []) ids.add(u)
  for (const t of tasks) for (const a of t.assignees) ids.add(a)
  const rows: Member[] = [...ids].map((id) => {
    const s = sectionsFor(tasks, id, date, since)
    const user = users.get(id)
    const projectUser = project?.users.find((u) => u.user === id)
    return {
      id,
      label: user?.full_name || projectUser?.full_name || id,
      image: user?.user_image ?? projectUser?.image ?? null,
      open: openCount(s),
      overdue: s.overdue.length,
      done: s.done.length,
    }
  })
  rows.sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.label.localeCompare(b.label))
  const unassigned = sectionsFor(tasks, null, date, since)
  const unassignedOpen = openCount(unassigned)
  if (unassignedOpen > 0 || unassigned.done.length > 0) {
    rows.push({ id: null, label: 'Unassigned', image: null, open: unassignedOpen, overdue: unassigned.overdue.length, done: unassigned.done.length })
  }
  return rows
}

export function meetingSubject(projectLabel: string, date: string): string {
  return `Daily meeting · ${projectLabel} · ${formatDate(date, 'd MMM yyyy')}`
}
