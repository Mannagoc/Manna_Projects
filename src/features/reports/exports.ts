/**
 * CSV / XLSX column sets for the reports (pure). The same `ExportColumn`
 * shape feeds both `toCsv` (lib/csv) and `downloadXlsx` (lib/xlsx), so every
 * tab exports exactly what its table shows, with dates written long-form
 * ("18 Oct 2026") and rates as percentages.
 */
import type { AppUser, Meeting } from '@/domain/types'
import { STATUS_BY_VALUE } from '@/domain/constants'
import type { Extension, PersonStats, TaskLateness } from '@/domain/deadlines'
import { type HoursByUser, type LatenessLedgerRow, type PeopleReportRow, type ProjectReportModel, ledgerToRows } from '@/domain/reports'
import { formatDateTime, formatLongDate } from '@/domain/dates'
import type { XlsxSheet } from '@/lib/xlsx'
import { type ProjectRow, formatRate, userName } from './reportModel'

export interface ExportColumn<T> {
  header: string
  value: (row: T) => unknown
  width?: number
}

/** A typed sheet as the loosely typed `XlsxSheet` the xlsx helper accepts. */
export function toSheet<T>(name: string, rows: readonly T[], columns?: readonly ExportColumn<T>[]): XlsxSheet {
  return { name, rows, columns } as unknown as XlsxSheet
}

const date = (s: string | null | undefined): string => (s ? formatLongDate(s) : '')
const statusLabel = (s: string): string => STATUS_BY_VALUE[s as keyof typeof STATUS_BY_VALUE]?.label ?? s

// ---------------------------------------------------------------------------
// Projects tab
// ---------------------------------------------------------------------------

export function projectsExportColumns(): ExportColumn<ProjectRow>[] {
  return [
    { header: 'Project', value: (r) => r.title, width: 32 },
    { header: 'ID', value: (r) => r.name },
    { header: 'Space', value: (r) => r.space },
    { header: 'Status', value: (r) => r.statusLabel },
    { header: '% complete', value: (r) => r.stats.percentComplete },
    { header: 'Tasks', value: (r) => r.stats.total },
    { header: 'Open', value: (r) => r.stats.open },
    { header: 'Overdue', value: (r) => r.stats.overdue },
    { header: 'Completed', value: (r) => r.stats.completed },
    { header: 'Planned start', value: (r) => date(r.project.expected_start_date) },
    { header: 'Planned end', value: (r) => date(r.project.expected_end_date) },
    { header: 'Actual start', value: (r) => date(r.stats.actualStart) },
    { header: 'Actual end', value: (r) => date(r.stats.actualEnd) },
    { header: 'Planned days', value: (r) => r.stats.plannedDays },
    { header: 'Actual days', value: (r) => r.stats.actualDays },
    { header: 'Extension days', value: (r) => r.stats.extensionDays },
    { header: 'Late tasks', value: (r) => r.stats.lateCount },
    { header: 'Total late days', value: (r) => r.stats.totalLateDays },
    { header: 'Deadline moves', value: (r) => r.stats.dueMoves },
    { header: 'Days extended', value: (r) => r.stats.extendedDays },
    { header: 'On-time rate', value: (r) => formatRate(r.stats.onTimeRate) },
    { header: 'Hours logged', value: (r) => r.stats.hoursLogged },
    { header: 'Hours estimated', value: (r) => r.stats.estimatedHours },
    { header: 'Meetings', value: (r) => r.stats.meetingCount },
  ]
}

// ---------------------------------------------------------------------------
// People tab
// ---------------------------------------------------------------------------

export function peopleExportColumns(): ExportColumn<PeopleReportRow>[] {
  return [
    { header: 'Person', value: (r) => r.full_name, width: 24 },
    { header: 'User', value: (r) => r.user, width: 30 },
    { header: 'Assigned', value: (r) => r.assigned },
    { header: 'Open', value: (r) => r.open },
    { header: 'Completed', value: (r) => r.completed },
    { header: 'On time', value: (r) => r.onTime },
    { header: 'Late', value: (r) => r.late },
    { header: 'On-time rate', value: (r) => formatRate(r.onTimeRate) },
    { header: 'Late days', value: (r) => r.lateDays },
    { header: 'Avg late days', value: (r) => r.avgLate },
    { header: 'Max late days', value: (r) => r.maxLate },
    { header: 'Open overdue', value: (r) => r.openOverdue },
    { header: 'Hours logged', value: (r) => r.hoursLogged },
    { header: 'Open estimate (h)', value: (r) => r.openHours },
  ]
}

// ---------------------------------------------------------------------------
// Lateness ledger
// ---------------------------------------------------------------------------

/** Ledger export reuses `ledgerToRows` (header + string rows) as columns over `string[]` rows. */
export function ledgerExport(rows: LatenessLedgerRow[], users: AppUser[]): { columns: ExportColumn<string[]>[]; rows: string[][] } {
  const [header = [], ...body] = ledgerToRows(rows, users)
  return {
    columns: header.map((h, i) => ({ header: h, value: (r: string[]) => r[i] ?? '' })),
    rows: body,
  }
}

// ---------------------------------------------------------------------------
// Project report
// ---------------------------------------------------------------------------

export function taskLatenessColumns(users: AppUser[]): ExportColumn<TaskLateness>[] {
  const nameOf = (id: string) => userName(users, id)
  return [
    { header: 'Task', value: (r) => r.name },
    { header: 'Subject', value: (r) => r.subject, width: 40 },
    { header: 'Status', value: (r) => statusLabel(r.status) },
    { header: 'Responsible', value: (r) => r.responsible.map(nameOf).join(', '), width: 28 },
    { header: 'Original due', value: (r) => date(r.originalDue) },
    { header: 'Current due', value: (r) => date(r.due) },
    { header: 'Completed on', value: (r) => date(r.completedOn) },
    { header: 'Days late', value: (r) => r.daysLate },
    { header: 'Late vs original', value: (r) => r.lateVsOriginal },
    { header: 'Deadline moves', value: (r) => r.extensionCount },
    { header: 'Days extended', value: (r) => r.extendedDays },
  ]
}

export type ExtensionRow = Extension & { task: string; subject: string }

export function extensionColumns(users: AppUser[]): ExportColumn<ExtensionRow>[] {
  const nameOf = (id: string | null) => (id ? userName(users, id) : '')
  return [
    { header: 'Task', value: (r) => r.task },
    { header: 'Subject', value: (r) => r.subject, width: 40 },
    { header: 'Moved on', value: (r) => formatDateTime(r.date, 'd MMM yyyy, HH:mm') },
    { header: 'From', value: (r) => date(r.from) },
    { header: 'To', value: (r) => date(r.to) },
    { header: 'Days', value: (r) => r.days },
    { header: 'By', value: (r) => nameOf(r.by) },
    { header: 'Reason', value: (r) => r.reason ?? '', width: 40 },
    { header: 'Source', value: (r) => r.source },
  ]
}

export function personStatsColumns(users: AppUser[]): ExportColumn<PersonStats>[] {
  return [
    { header: 'Person', value: (r) => userName(users, r.user), width: 24 },
    { header: 'Assigned', value: (r) => r.assigned },
    { header: 'Completed', value: (r) => r.completed },
    { header: 'On time', value: (r) => r.onTime },
    { header: 'Late', value: (r) => r.late },
    { header: 'On-time rate', value: (r) => formatRate(r.onTimeRate) },
    { header: 'Late days', value: (r) => r.lateDays },
    { header: 'Avg late days', value: (r) => r.avgLate },
    { header: 'Open overdue', value: (r) => r.openOverdue },
    { header: 'Hours logged', value: (r) => r.hoursLogged },
  ]
}

export function hoursColumns(users: AppUser[]): ExportColumn<HoursByUser>[] {
  return [
    { header: 'Person', value: (r) => userName(users, r.user), width: 24 },
    { header: 'Hours', value: (r) => r.hours },
  ]
}

export function meetingColumns(): ExportColumn<Meeting>[] {
  return [
    { header: 'Date', value: (m) => formatDateTime(m.starts_on, 'd MMM yyyy, HH:mm') },
    { header: 'Meeting', value: (m) => m.subject, width: 40 },
    { header: 'Status', value: (m) => m.status },
    { header: 'Participants', value: (m) => m.participants.length },
  ]
}

/** Key/value summary rows for the first sheet of the workbook. */
export function projectSummaryRows(model: ProjectReportModel, users: AppUser[]): Array<{ Field: string; Value: string | number }> {
  const { project: p, stats } = model
  const members = p.users.map((u) => u.full_name || u.user).join(', ')
  return [
    { Field: 'Project', Value: p.project_name },
    { Field: 'ID', Value: p.name },
    { Field: 'Space', Value: p.project_type ?? 'General' },
    { Field: 'Status', Value: model.statusLabel },
    { Field: 'Owner', Value: userName(users, p.owner) },
    { Field: 'Members', Value: members },
    { Field: 'Planned start', Value: date(p.expected_start_date) },
    { Field: 'Planned end', Value: date(p.expected_end_date) },
    { Field: 'Actual start', Value: date(stats.actualStart) },
    { Field: 'Actual end', Value: date(stats.actualEnd) },
    { Field: `Planned days (${model.dayBasis})`, Value: stats.plannedDays ?? '' },
    { Field: `Actual days (${model.dayBasis})`, Value: stats.actualDays ?? '' },
    { Field: 'Extension days', Value: stats.extensionDays },
    { Field: '% complete', Value: stats.percentComplete },
    { Field: 'Tasks', Value: stats.total },
    { Field: 'Completed', Value: stats.completed },
    { Field: 'Open', Value: stats.open },
    { Field: 'Overdue', Value: stats.overdue },
    { Field: 'Late tasks', Value: stats.lateCount },
    { Field: 'Total late days', Value: stats.totalLateDays },
    { Field: 'Deadline moves', Value: stats.dueMoves },
    { Field: 'Days extended', Value: stats.extendedDays },
    { Field: 'On-time rate', Value: formatRate(stats.onTimeRate) },
    { Field: 'Hours logged', Value: stats.hoursLogged },
    { Field: 'Hours estimated', Value: stats.estimatedHours },
    { Field: 'Meetings', Value: stats.meetingCount },
    { Field: 'Comments', Value: stats.commentCount },
    { Field: 'Generated', Value: date(model.generatedAt) },
  ]
}

/** Every sheet of the project report workbook. */
export function projectReportSheets(model: ProjectReportModel, users: AppUser[]): XlsxSheet[] {
  return [
    toSheet('Summary', projectSummaryRows(model, users)),
    toSheet('Tasks', model.tasks, taskLatenessColumns(users)),
    toSheet('Late tasks', model.lateTasks, taskLatenessColumns(users)),
    toSheet('Extensions', model.extensions, extensionColumns(users)),
    toSheet('People', model.people, personStatsColumns(users)),
    toSheet('Hours', model.hoursByUser, hoursColumns(users)),
    toSheet('Meetings', model.meetings, meetingColumns()),
  ]
}
