/**
 * Version history and ToDo-based assignment history (ARCHITECTURE §14 items 7, 8).
 *
 *  - `docinfo.versions` is capped at 10, so reports query `Version` via
 *    `get_list` (`ref_doctype`, `docname`, `data`, `owner`, `creation`)
 *  - `data.changed` values are display-formatted (dd-mm-yyyy) → normalised to ISO
 *  - Version/ToDo need read rights (System Manager, or Projects Manager after
 *    the Setup wizard); 403 → empty results
 */
import type { VersionEntry } from '@/domain/types'
import type { DocinfoWire } from '../frappe/client'
import { type ToDoWire, type VersionWire, toVersionEntry } from '../frappe/wire'
import { type ErpContext, chunk, tolerate, unique } from './context'

export const VERSION_FIELDS: string[] = ['name', 'owner', 'creation', 'docname', 'data']

function byCreation(a: VersionEntry, b: VersionEntry): number {
  return a.creation < b.creation ? -1 : a.creation > b.creation ? 1 : 0
}

export async function listVersions(ctx: ErpContext, docname: string): Promise<VersionEntry[]> {
  const rows = await tolerate(
    () =>
      ctx.client.getList<VersionWire>('Version', {
        fields: VERSION_FIELDS,
        filters: [
          ['ref_doctype', '=', 'Task'],
          ['docname', '=', docname],
        ],
        orderBy: 'creation asc',
        limitPageLength: 0,
      }),
    [] as VersionWire[],
  )
  return rows.map((v) => toVersionEntry(v, ctx.dateFormat, docname)).sort(byCreation)
}

/** One `get_list` per 200 names (`docname in [...]`). */
export async function listVersionsFor(ctx: ErpContext, names: string[]): Promise<Record<string, VersionEntry[]>> {
  const out: Record<string, VersionEntry[]> = {}
  const wanted = unique(names.filter(Boolean))
  for (const n of wanted) out[n] = []
  if (wanted.length === 0) return out
  for (const batch of chunk(wanted, 200)) {
    const rows = await tolerate(
      () =>
        ctx.client.getList<VersionWire>('Version', {
          fields: VERSION_FIELDS,
          filters: [
            ['ref_doctype', '=', 'Task'],
            ['docname', 'in', batch],
          ],
          orderBy: 'creation asc',
          limitPageLength: 0,
        }),
      [] as VersionWire[],
    )
    for (const v of rows) {
      const entry = toVersionEntry(v, ctx.dateFormat)
      if (!entry.docname) continue
      ;(out[entry.docname] ??= []).push(entry)
    }
  }
  for (const list of Object.values(out)) list.sort(byCreation)
  return out
}

/** Versions for a task detail: full history when `Version` is readable, else the (≤10) docinfo rows. */
export async function versionsForDetail(ctx: ErpContext, docname: string, docinfoVersions: DocinfoWire['versions']): Promise<VersionEntry[]> {
  const full = await listVersions(ctx, docname)
  if (full.length > 0) return full
  return (docinfoVersions ?? []).map((v) => toVersionEntry(v, ctx.dateFormat, docname)).sort(byCreation)
}

/** Historical assignees from ToDo rows (any status). Members only see their own rows; 403 → `{}`. */
export async function assignmentHistory(ctx: ErpContext, names: string[]): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {}
  const wanted = unique(names.filter(Boolean))
  if (wanted.length === 0) return out
  for (const batch of chunk(wanted, 200)) {
    const rows = await tolerate(
      () =>
        ctx.client.getList<ToDoWire>('ToDo', {
          fields: ['reference_name', 'allocated_to', 'status'],
          filters: [
            ['reference_type', '=', 'Task'],
            ['reference_name', 'in', batch],
          ],
          orderBy: 'creation asc',
          limitPageLength: 0,
        }),
      null as ToDoWire[] | null,
    )
    if (rows === null) return {}
    for (const r of rows) {
      if (!r.reference_name || !r.allocated_to) continue
      const list = out[r.reference_name] ?? []
      if (!list.includes(r.allocated_to)) list.push(r.allocated_to)
      out[r.reference_name] = list
    }
  }
  return out
}
