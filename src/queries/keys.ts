/**
 * Query keys. `keys.tasks.all` is the prefix of every task query (lists,
 * details, versions) so optimistic updates can patch all of them at once.
 */
import type { MeetingQuery, ProjectQuery, TaskQuery, TimeQuery } from '@/domain/types'

export const keys = {
  tasks: {
    all: ['tasks'] as const,
    lists: () => ['tasks', 'list'] as const,
    list: (q: TaskQuery) => ['tasks', 'list', q] as const,
    details: () => ['tasks', 'detail'] as const,
    detail: (name: string) => ['tasks', 'detail', name] as const,
    versions: (name: string) => ['tasks', 'versions', name] as const,
    versionsFor: (names: string[]) => ['tasks', 'versionsFor', [...names].sort()] as const,
    history: (names: string[]) => ['tasks', 'history', [...names].sort()] as const,
  },
  projects: {
    all: ['projects'] as const,
    list: (q: ProjectQuery = {}) => ['projects', 'list', q] as const,
    detail: (name: string) => ['projects', 'detail', name] as const,
  },
  spaces: { all: ['spaces'] as const },
  users: { all: ['users'] as const, me: ['users', 'me'] as const },
  comments: {
    all: ['comments'] as const,
    list: (task: string) => ['comments', task] as const,
  },
  time: {
    all: ['time'] as const,
    list: (q: TimeQuery) => ['time', q] as const,
  },
  notifications: { all: ['notifications'] as const },
  meetings: {
    all: ['meetings'] as const,
    list: (q: MeetingQuery) => ['meetings', 'list', q] as const,
    detail: (id: string) => ['meetings', 'detail', id] as const,
  },
  tags: { all: ['tags'] as const },
  follow: (task: string) => ['follow', task] as const,
  search: (text: string) => ['search', text] as const,
  settings: (key: string) => ['settings', key] as const,
  admin: {
    all: ['admin'] as const,
    diagnostics: ['admin', 'diagnostics'] as const,
    permissions: (doctype: string) => ['admin', 'permissions', doctype] as const,
    userPermissions: (user?: string) => ['admin', 'userPermissions', user ?? ''] as const,
  },
} as const
