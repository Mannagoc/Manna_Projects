/**
 * Command-palette search: tasks by subject/name, projects by title/name,
 * spaces and (cached) users. Every query is best-effort so one 403 does not
 * blank the palette.
 */
import type { SearchHit } from '@/domain/types'
import { type ErpContext, bestEffort } from './context'

interface TaskHit {
  name: string
  subject?: string | null
  status?: string | null
  project?: string | null
}

interface ProjectHit {
  name: string
  project_name?: string | null
  project_type?: string | null
}

interface SpaceHit {
  name: string
}

export function createSearch(ctx: ErpContext): (text: string) => Promise<SearchHit[]> {
  return async (text) => {
    await ctx.requireSession()
    const q = text.trim()
    if (!q) return []
    const like = `%${q}%`
    const [tasks, projects, spaces] = await Promise.all([
      bestEffort(
        () =>
          ctx.client.getList<TaskHit>('Task', {
            fields: ['name', 'subject', 'status', 'project'],
            filters: [['status', '!=', 'Template']],
            orFilters: [
              ['subject', 'like', like],
              ['name', 'like', like],
            ],
            orderBy: 'modified desc',
            limitPageLength: 12,
          }),
        [] as TaskHit[],
      ),
      bestEffort(
        () =>
          ctx.client.getList<ProjectHit>('Project', {
            fields: ['name', 'project_name', 'project_type'],
            orFilters: [
              ['project_name', 'like', like],
              ['name', 'like', like],
            ],
            orderBy: 'modified desc',
            limitPageLength: 8,
          }),
        [] as ProjectHit[],
      ),
      bestEffort(() => ctx.client.getList<SpaceHit>('Project Type', { fields: ['name'], filters: [['name', 'like', like]], limitPageLength: 5 }), [] as SpaceHit[]),
    ])

    for (const p of projects) ctx.projectTitles.set(p.name, p.project_name ?? p.name)

    const hits: SearchHit[] = []
    for (const t of tasks) {
      const projectTitle = t.project ? (ctx.projectTitles.get(t.project) ?? t.project) : ''
      hits.push({ kind: 'task', name: t.name, title: t.subject ?? t.name, subtitle: [projectTitle, t.status ?? ''].filter(Boolean).join(' · '), route: `/task/${t.name}` })
    }
    for (const p of projects) {
      hits.push({ kind: 'project', name: p.name, title: p.project_name ?? p.name, subtitle: p.project_type ?? 'General', route: `/project/${p.name}` })
    }
    for (const s of spaces) {
      hits.push({ kind: 'space', name: s.name, title: s.name, subtitle: 'Space', route: `/space/${encodeURIComponent(s.name)}` })
    }
    const lower = q.toLowerCase()
    for (const u of ctx.users.values()) {
      if (!u.enabled) continue
      if (u.full_name.toLowerCase().includes(lower) || u.name.toLowerCase().includes(lower)) {
        hits.push({ kind: 'user', name: u.name, title: u.full_name, subtitle: u.name })
      }
      if (hits.length >= 30) break
    }
    return hits.slice(0, 30)
  }
}
