import { describe, expect, it } from 'vitest'
import type { LatenessContext } from '@/domain/deadlines'
import { buildLatenessLedger } from '@/domain/reports'
import { TODAY, USERS, dt, makeCompletedTask, makeDueMoveVersion, makeProject, makeTask, makeUser } from '@/test/fixtures'
import { ledgerExport, projectsExportColumns, toSheet } from '../exports'
import {
  DEFAULT_LEDGER_FILTERS,
  buildProjectRows,
  exportFilename,
  filterLedger,
  filterProjectRows,
  formatDays,
  formatRate,
  presetRange,
  projectTotals,
  tasksOfUser,
  workspaceSpanStart,
} from '../reportModel'

const ctx: LatenessContext = { today: TODAY }

const p1 = makeProject({ name: 'PROJ-0001', project_name: 'Grinder line', project_type: 'Engineering', expected_start_date: '2026-09-01', expected_end_date: '2026-10-10' })
const p2 = makeProject({ name: 'PROJ-0002', project_name: 'Autoclave', project_type: null, status: 'Completed' })

const tasks = [
  // on time, late (2 days), no due, open overdue in PROJ-0001
  makeCompletedTask('2026-10-05', '2026-10-05', { name: 'T1', project: 'PROJ-0001', completed_by: USERS.arun }),
  makeCompletedTask('2026-10-05', '2026-10-07', { name: 'T2', project: 'PROJ-0001', completed_by: USERS.priya }),
  makeCompletedTask(null, '2026-10-08', { name: 'T3', project: 'PROJ-0001', completed_by: USERS.arun }),
  makeTask({ name: 'T4', project: 'PROJ-0001', exp_end_date: dt('2026-10-10'), assignees: [USERS.priya] }),
  // PROJ-0002: one late completion
  makeCompletedTask('2026-10-01', '2026-10-04', { name: 'T5', project: 'PROJ-0002', completed_by: USERS.vijay }),
]

describe('formatters', () => {
  it('formats rates and days with an em dash for unknowns', () => {
    expect(formatRate(0.857)).toBe('86%')
    expect(formatRate(null)).toBe('—')
    expect(formatDays(12)).toBe('12')
    expect(formatDays(null)).toBe('—')
    expect(exportFilename('projects', TODAY)).toBe('manna-projects-projects-2026-10-14')
  })
})

describe('buildProjectRows / projectTotals', () => {
  const rows = buildProjectRows([p1, p2], tasks, ctx)

  it('builds one row per project with its stats and on-time counters', () => {
    expect(rows.map((r) => r.name)).toEqual(['PROJ-0001', 'PROJ-0002'])
    const r1 = rows[0]!
    expect(r1.space).toBe('Engineering')
    expect(rows[1]!.space).toBe('General')
    expect(r1.stats.total).toBe(4)
    expect(r1.stats.completed).toBe(3)
    expect(r1.stats.overdue).toBe(1)
    expect(r1.completedWithDue).toBe(2)
    expect(r1.lateCompleted).toBe(1)
    expect(r1.stats.plannedDays).toBe(39)
  })

  it('aggregates totals and the on-time rate across the shown projects', () => {
    const t = projectTotals(rows)
    expect(t.projects).toBe(2)
    expect(t.total).toBe(5)
    expect(t.completed).toBe(4)
    expect(t.overdue).toBe(1)
    // 3 completed-with-due in total, 2 of them late → 1/3 on time
    expect(t.onTimeRate).toBeCloseTo(1 / 3)
    expect(projectTotals([]).onTimeRate).toBeNull()
  })

  it('filters by status, space and search', () => {
    expect(filterProjectRows(rows, { status: 'active', space: 'all', search: '' }).map((r) => r.name)).toEqual(['PROJ-0001'])
    expect(filterProjectRows(rows, { status: 'all', space: 'all', search: '' })).toHaveLength(2)
    expect(filterProjectRows(rows, { status: 'Completed', space: 'all', search: '' }).map((r) => r.name)).toEqual(['PROJ-0002'])
    expect(filterProjectRows(rows, { status: 'all', space: 'General', search: '' }).map((r) => r.name)).toEqual(['PROJ-0002'])
    expect(filterProjectRows(rows, { status: 'all', space: 'all', search: 'grind' }).map((r) => r.name)).toEqual(['PROJ-0001'])
    expect(filterProjectRows(rows, { status: 'all', space: 'all', search: 'proj-0002' }).map((r) => r.name)).toEqual(['PROJ-0002'])
  })

  it('exports the same numbers the table shows', () => {
    const cols = projectsExportColumns()
    const get = (header: string) => cols.find((c) => c.header === header)!.value(rows[0]!)
    expect(get('Project')).toBe('Grinder line')
    expect(get('Space')).toBe('Engineering')
    expect(get('Completed')).toBe(3)
    expect(get('Planned days')).toBe(39)
    expect(get('On-time rate')).toBe('50%')
    const sheet = toSheet('Projects', rows, cols)
    expect(sheet.name).toBe('Projects')
    expect(sheet.rows).toHaveLength(2)
  })
})

describe('presetRange', () => {
  it('derives windows from today', () => {
    expect(presetRange('30d', TODAY)).toEqual({ from: '2026-09-15', to: TODAY })
    expect(presetRange('90d', TODAY)).toEqual({ from: '2026-07-17', to: TODAY })
    expect(presetRange('month', TODAY)).toEqual({ from: '2026-10-01', to: TODAY })
    expect(presetRange('lastMonth', TODAY)).toEqual({ from: '2026-09-01', to: '2026-09-30' })
    expect(presetRange('all', TODAY)).toEqual({ from: null, to: null })
    expect(presetRange('custom', TODAY)).toEqual({ from: null, to: null })
  })
})

describe('filterLedger', () => {
  const versions = { T4: [makeDueMoveVersion('T4', '2026-10-03', '2026-10-10', dt('2026-10-02', '11:00:00'))] }
  const ledger = buildLatenessLedger(tasks, { ...ctx, versions }, [p1, p2])

  it('builds rows for late, overdue and extended tasks only', () => {
    expect(ledger.map((r) => r.task).sort()).toEqual(['T2', 'T4', 'T5'])
    expect(ledger.find((r) => r.task === 'T4')?.kind).toBe('overdue')
    expect(ledger.find((r) => r.task === 'T2')?.kind).toBe('late')
  })

  it('filters by project, person, kind and date window', () => {
    expect(filterLedger(ledger, { ...DEFAULT_LEDGER_FILTERS, project: 'PROJ-0002' }).map((r) => r.task)).toEqual(['T5'])
    expect(filterLedger(ledger, { ...DEFAULT_LEDGER_FILTERS, person: USERS.priya }).map((r) => r.task).sort()).toEqual(['T2', 'T4'])
    expect(filterLedger(ledger, { ...DEFAULT_LEDGER_FILTERS, kind: 'overdue' }).map((r) => r.task)).toEqual(['T4'])
    expect(filterLedger(ledger, { ...DEFAULT_LEDGER_FILTERS, kind: 'open' }).map((r) => r.task)).toEqual(['T4'])
    expect(filterLedger(ledger, { ...DEFAULT_LEDGER_FILTERS, kind: 'completed' }).map((r) => r.task).sort()).toEqual(['T2', 'T5'])
    // completion date for completed rows, due date for open ones
    expect(filterLedger(ledger, { ...DEFAULT_LEDGER_FILTERS, from: '2026-10-05', to: '2026-10-07' }).map((r) => r.task)).toEqual(['T2'])
    expect(filterLedger(ledger, { ...DEFAULT_LEDGER_FILTERS, from: '2026-10-10', to: '2026-10-10' }).map((r) => r.task)).toEqual(['T4'])
  })

  it('exports header-aligned string rows', () => {
    const users = [makeUser(USERS.priya), makeUser(USERS.vijay)]
    const { columns, rows } = ledgerExport(ledger, users)
    expect(columns.map((c) => c.header)).toContain('Responsible')
    expect(rows).toHaveLength(ledger.length)
    const responsible = columns.findIndex((c) => c.header === 'Responsible')
    const t5 = rows.find((r) => r[0] === 'T5')!
    expect(columns[responsible]!.value(t5)).toBe('Vijay Kumar')
  })
})

describe('spans and ownership', () => {
  it('finds the earliest project start or task creation', () => {
    expect(workspaceSpanStart([p1, p2], tasks, TODAY)).toBe('2026-09-01')
    expect(workspaceSpanStart([], [], TODAY)).toBe('2025-10-14')
  })
  it('lists the tasks a person is responsible for', () => {
    expect(tasksOfUser(tasks, USERS.priya).map((t) => t.name).sort()).toEqual(['T2', 'T4'])
  })
})
