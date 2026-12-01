/**
 * Time tracking over Timesheet + Timesheet Detail (ARCHITECTURE §14 item 29).
 *
 *  - list: `Timesheet Detail` rows (child query with `parent: "Timesheet"`)
 *    joined client-side with their `Timesheet` (employee, user, docstatus ≠ 2)
 *  - add: find today's Draft Timesheet of the user (else insert one), append a
 *    row through `frappe.client.save` of the full doc (needs `modified`)
 *  - remove: save the doc without the row (delete the sheet when it was the
 *    only row — `time_logs` is mandatory)
 *  - `from_time` is chained after the sheet's last row so the user-overlap
 *    check does not reject two manual entries on one day
 */
import type { TimeAdapter } from '../adapter'
import type { NewTimeEntry, TimeEntry, TimeQuery } from '@/domain/types'
import { dateOnly, isDateString, parseDateTime, toDateTimeString } from '@/domain/dates'
import type { FilterTuple } from '../frappe/client'
import { type TimesheetDetailWire, type TimesheetWire, toTimeEntry } from '../frappe/wire'
import { type ErpContext, bestEffort, chunk, notFound, tolerate, unique, validationError } from './context'

export const TIMESHEET_DETAIL_FIELDS: string[] = ['name', 'parent', 'idx', 'task', 'project', 'hours', 'from_time', 'to_time', 'description', 'activity_type', 'completed']
export const TIMESHEET_FIELDS: string[] = ['name', 'employee', 'employee_name', 'user', 'owner', 'docstatus', 'status', 'start_date', 'end_date', 'parent_project', 'modified']

type SheetSummary = Pick<TimesheetWire, 'name' | 'employee' | 'user' | 'owner' | 'docstatus' | 'start_date'>

function byDateDesc(a: TimeEntry, b: TimeEntry): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  return (a.from_time ?? '') < (b.from_time ?? '') ? 1 : -1
}

export async function listTimeEntries(ctx: ErpContext, q: TimeQuery): Promise<TimeEntry[]> {
  const { client } = ctx
  const rowFilters: FilterTuple[] = [['parenttype', '=', 'Timesheet']]
  if (q.task) rowFilters.push(['task', '=', q.task])
  if (q.project) rowFilters.push(['project', '=', q.project])
  const rows = await tolerate(
    () => client.getList<TimesheetDetailWire>('Timesheet Detail', { parent: 'Timesheet', fields: TIMESHEET_DETAIL_FIELDS, filters: rowFilters, orderBy: 'from_time desc', limitPageLength: 0 }),
    [] as TimesheetDetailWire[],
  )
  if (rows.length === 0) return []

  const parents = unique(rows.map((r) => r.parent).filter((p): p is string => typeof p === 'string' && p !== ''))
  const sheets = new Map<string, SheetSummary>()
  for (const batch of chunk(parents, 200)) {
    const filters: FilterTuple[] = [
      ['name', 'in', batch],
      ['docstatus', '!=', 2],
    ]
    if (q.user) filters.push(['user', '=', q.user])
    if (q.from) filters.push(['end_date', '>=', q.from])
    if (q.to) filters.push(['start_date', '<=', q.to])
    const list = await tolerate(() => client.getList<TimesheetWire>('Timesheet', { fields: TIMESHEET_FIELDS, filters, limitPageLength: 0 }), [] as TimesheetWire[])
    for (const s of list) sheets.set(s.name, s)
  }

  const out: TimeEntry[] = []
  for (const r of rows) {
    const sheet = r.parent ? sheets.get(r.parent) : undefined
    if (!sheet) continue
    const entry = toTimeEntry(r, sheet)
    if (q.user && entry.user !== q.user) continue
    if (q.from && entry.date && entry.date < q.from) continue
    if (q.to && entry.date && entry.date > q.to) continue
    out.push(entry)
  }
  return out.sort(byDateDesc)
}

async function findDraftSheet(ctx: ErpContext, user: string, date: string): Promise<TimesheetWire | null> {
  const rows = await bestEffort(
    () =>
      ctx.client.getList<TimesheetWire>('Timesheet', {
        fields: ['name', 'modified'],
        filters: [
          ['docstatus', '=', 0],
          ['user', '=', user],
          ['start_date', '=', date],
          ['end_date', '=', date],
        ],
        orderBy: 'modified desc',
        limitPageLength: 1,
      }),
    [] as TimesheetWire[],
  )
  if (!rows[0]) return null
  return ctx.client.getDoc<TimesheetWire>('Timesheet', rows[0].name)
}

async function employeeFor(ctx: ErpContext, user: string): Promise<string | null> {
  if (ctx.session?.name === user) return ctx.session.employee
  const rows = await bestEffort(() => ctx.client.getList<{ name: string }>('Employee', { fields: ['name'], filters: [['user_id', '=', user]], limitPageLength: 1 }), [] as Array<{ name: string }>)
  return rows[0]?.name ?? null
}

/** Next free slot on the sheet for `date`: after the latest `to_time` of that day, else 09:00. */
function nextSlot(sheet: TimesheetWire | null, date: string): string {
  let latest: string | null = null
  for (const row of sheet?.time_logs ?? []) {
    const to = typeof row.to_time === 'string' ? row.to_time : null
    if (to && dateOnly(to) === date && (!latest || to > latest)) latest = to
  }
  return latest ?? `${date} 09:00:00`
}

function plusHours(from: string, hours: number): string | null {
  const d = parseDateTime(from)
  if (!d) return null
  return toDateTimeString(new Date(d.getTime() + Math.round(hours * 3600 * 1000)))
}

export async function addTimeEntry(ctx: ErpContext, e: NewTimeEntry): Promise<TimeEntry> {
  const me = await ctx.requireSession()
  const user = e.user?.trim() || me.name
  if (!(e.hours > 0)) throw validationError('Hours must be greater than zero')
  const date = e.date && isDateString(e.date) ? e.date : ctx.today()
  const employee = await employeeFor(ctx, user)
  const existing = await findDraftSheet(ctx, user, date)
  const fromTime = e.from_time ?? nextSlot(existing, date)
  const toTime = e.to_time ?? plusHours(fromTime, e.hours)
  const row: Record<string, unknown> = {
    doctype: 'Timesheet Detail',
    task: e.task,
    hours: Math.round(e.hours * 1000) / 1000,
    from_time: fromTime,
  }
  if (toTime) row.to_time = toTime
  if (e.project) row.project = e.project
  if (e.description) row.description = e.description
  if (e.activity_type) row.activity_type = e.activity_type

  let saved: TimesheetWire
  if (existing) {
    const beforeNames = new Set((existing.time_logs ?? []).map((r) => r.name))
    saved = await ctx.client.save<TimesheetWire>({ ...existing, doctype: 'Timesheet', name: existing.name, time_logs: [...(existing.time_logs ?? []), row] })
    const added = (saved.time_logs ?? []).find((r) => !beforeNames.has(r.name)) ?? saved.time_logs?.[saved.time_logs.length - 1]
    if (!added) throw validationError('Timesheet row was not saved')
    return toTimeEntry(added, saved)
  }
  const doc: Record<string, unknown> & { doctype: string } = { doctype: 'Timesheet', naming_series: 'TS-.YYYY.-', time_logs: [row] }
  if (employee) doc.employee = employee
  saved = await ctx.client.insert<TimesheetWire>(doc)
  const added = saved.time_logs?.[0]
  if (!added) throw validationError('Timesheet row was not saved')
  return toTimeEntry(added, { ...saved, user: saved.user ?? user })
}

export async function removeTimeEntry(ctx: ErpContext, rowName: string): Promise<void> {
  await ctx.requireSession()
  const rows = await ctx.client.getList<TimesheetDetailWire>('Timesheet Detail', {
    parent: 'Timesheet',
    fields: ['name', 'parent'],
    filters: [
      ['name', '=', rowName],
      ['parenttype', '=', 'Timesheet'],
    ],
    limitPageLength: 1,
  })
  const parent = rows[0]?.parent
  if (!parent) throw notFound('Timesheet Detail', rowName)
  const sheet = await ctx.client.getDoc<TimesheetWire>('Timesheet', parent)
  if (sheet.docstatus === 1 || sheet.docstatus === 2) throw validationError(`Timesheet ${parent} is submitted; its rows cannot be removed`)
  const remaining = (sheet.time_logs ?? []).filter((r) => r.name !== rowName)
  if (remaining.length === 0) {
    await ctx.client.deleteDoc('Timesheet', parent)
    return
  }
  await ctx.client.save({ ...sheet, doctype: 'Timesheet', name: parent, time_logs: remaining })
}

export function createTime(ctx: ErpContext): TimeAdapter {
  return {
    async list(q) {
      await ctx.requireSession()
      return listTimeEntries(ctx, q)
    },
    add(e) {
      return addTimeEntry(ctx, e)
    },
    remove(id) {
      return removeTimeEntry(ctx, id)
    },
  }
}
