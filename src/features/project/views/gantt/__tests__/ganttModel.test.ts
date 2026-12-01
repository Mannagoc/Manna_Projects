import { describe, expect, it } from 'vitest'
import { TODAY, dt, makeTask } from '@/test/fixtures'
import { barDates, buildRows, criticalPath, dateForX, dependencyEdges, edgePath, ganttRange, headerBands, previewGeometry, weekendRects, xForDate } from '../ganttModel'

describe('gantt: drag preview and connectors', () => {
  const bar = { start: '2026-10-05', end: '2026-10-09', hasStart: true, hasDue: true, x: 100, width: 200, milestone: false }
  it('shifts, grows and shrinks the bar, never below one day', () => {
    expect(previewGeometry(bar, 'T', { name: 'T', mode: 'move', delta: 2 }, 40)).toMatchObject({ x: 180, width: 200 })
    expect(previewGeometry(bar, 'T', { name: 'T', mode: 'end', delta: -1 }, 40)).toMatchObject({ x: 100, width: 160 })
    expect(previewGeometry(bar, 'T', { name: 'T', mode: 'start', delta: 3 }, 40)).toMatchObject({ x: 220, width: 80 })
    expect(previewGeometry(bar, 'T', { name: 'T', mode: 'start', delta: 9 }, 40)).toMatchObject({ x: 260, width: 40 })
    expect(previewGeometry(bar, 'T', { name: 'other', mode: 'move', delta: 2 }, 40)).toBe(bar)
    expect(previewGeometry(bar, 'T', null, 40)).toBe(bar)
  })
  it('routes connectors forward directly and backward around the row', () => {
    expect(edgePath(100, 16, 200, 80)).toBe('M100,16 H108 V80 H200')
    expect(edgePath(100, 16, 90, 80)).toBe('M100,16 H108 V32 H82 V80 H90')
  })
})

describe('gantt: barDates', () => {
  it('spans start → due', () => {
    expect(barDates({ exp_start_date: dt('2026-10-05'), exp_end_date: dt('2026-10-09', '17:00:00') })).toEqual({ start: '2026-10-05', end: '2026-10-09', hasStart: true, hasDue: true })
  })
  it('runs from the day before the due date when there is no start', () => {
    expect(barDates({ exp_start_date: null, exp_end_date: dt('2026-10-09') })).toEqual({ start: '2026-10-08', end: '2026-10-09', hasStart: false, hasDue: true })
  })
  it('is a single day with only a start, and collapses onto the due day when start > due', () => {
    expect(barDates({ exp_start_date: dt('2026-10-05'), exp_end_date: null })).toEqual({ start: '2026-10-05', end: '2026-10-05', hasStart: true, hasDue: false })
    expect(barDates({ exp_start_date: dt('2026-10-12'), exp_end_date: dt('2026-10-09') })).toEqual({ start: '2026-10-09', end: '2026-10-09', hasStart: true, hasDue: true })
  })
  it('is null for an unscheduled task', () => {
    expect(barDates({ exp_start_date: null, exp_end_date: null })).toBeNull()
  })
})

describe('gantt: range and geometry', () => {
  it('covers at least six weeks around today, snapped to whole weeks', () => {
    const r = ganttRange([], TODAY) // Wed 14 Oct 2026 → 23 Sep … 4 Nov, snapped Mon 21 Sep … Sun 8 Nov
    expect(r.start).toBe('2026-09-21')
    expect(r.end).toBe('2026-11-08')
    expect(r.days).toBe(49)
  })
  it('extends to the data with 7 days before and 14 after', () => {
    const r = ganttRange([makeTask({ exp_start_date: dt('2026-08-10'), exp_end_date: dt('2026-12-01') })], TODAY)
    expect(r.start).toBe('2026-08-03') // 3 Aug is a Monday, 7 days before 10 Aug
    expect(r.end).toBe('2026-12-20') // 15 Dec + snapped to Sunday 20 Dec
  })
  it('maps dates to pixels and back', () => {
    const r = ganttRange([], TODAY)
    expect(xForDate('2026-09-21', r, 40)).toBe(0)
    expect(xForDate('2026-09-23', r, 40)).toBe(80)
    expect(dateForX(85, r, 40)).toBe('2026-09-23')
  })
  it('shades weekends as contiguous blocks', () => {
    const r = ganttRange([], TODAY)
    const rects = weekendRects(r, 10)
    expect(rects[0]).toEqual({ x: 50, width: 20 }) // Sat 26 + Sun 27 Sep
    expect(rects).toHaveLength(7)
  })
  it('builds month/day bands for the day zoom', () => {
    const r = ganttRange([], TODAY)
    const { top, bottom } = headerBands(r, 'day', 40)
    expect(top[0]?.label).toBe('September 2026')
    expect(top[0]?.width).toBe(10 * 40)
    expect(bottom).toHaveLength(49)
    expect(bottom[0]?.label).toBe('M 21')
  })
})

describe('gantt: rows', () => {
  const parent = makeTask({ name: 'P', subject: 'Parent', exp_start_date: dt('2026-10-05'), exp_end_date: dt('2026-10-16'), is_group: true })
  const child = makeTask({ name: 'C', subject: 'Child', parent_task: 'P', exp_end_date: dt('2026-10-09') })
  const undated = makeTask({ name: 'U', subject: 'Undated' })
  const range = ganttRange([parent, child], TODAY)

  it('nests open children under their parent and lists undated tasks separately', () => {
    const rows = buildRows([parent, child, undated], { separate: false, isOpen: () => true }, range, 40)
    expect(rows.scheduled.map((r) => [r.task.name, r.depth, r.childCount])).toEqual([
      ['P', 0, 1],
      ['C', 1, 0],
    ])
    expect(rows.unscheduled.map((t) => t.name)).toEqual(['U'])
  })
  it('hides collapsed children', () => {
    const rows = buildRows([parent, child], { separate: false, isOpen: () => false }, range, 40)
    expect(rows.scheduled.map((r) => r.task.name)).toEqual(['P'])
    expect(rows.scheduled[0]?.open).toBe(false)
  })
  it('flattens everything in separate mode', () => {
    const rows = buildRows([parent, child], { separate: true, isOpen: () => true }, range, 40)
    expect(rows.scheduled.map((r) => [r.task.name, r.depth])).toEqual([
      ['P', 0],
      ['C', 0],
    ])
  })
})

describe('gantt: dependencies and critical path', () => {
  const a = makeTask({ name: 'A', exp_start_date: dt('2026-10-01'), exp_end_date: dt('2026-10-05') }) // 5d
  const b = makeTask({ name: 'B', exp_start_date: dt('2026-10-06'), exp_end_date: dt('2026-10-08'), dependsOn: ['A'] }) // 3d
  const c = makeTask({ name: 'C', exp_start_date: dt('2026-10-06'), exp_end_date: dt('2026-10-15'), dependsOn: ['A'] }) // 10d
  const d = makeTask({ name: 'D', exp_start_date: dt('2026-10-16'), exp_end_date: dt('2026-10-17'), dependsOn: ['B', 'C', 'ghost'] }) // 2d
  const kid = makeTask({ name: 'K', parent_task: 'D', exp_end_date: dt('2026-10-17') })
  const group = { ...d, dependsOn: [...d.dependsOn, 'K'] } // ERPNext appends the child to the parent's depends_on

  it('skips unknown targets and parent←child links', () => {
    expect(dependencyEdges([a, b, c, group, kid])).toEqual([
      { from: 'A', to: 'B' },
      { from: 'A', to: 'C' },
      { from: 'B', to: 'D' },
      { from: 'C', to: 'D' },
    ])
  })
  it('finds the longest chain by duration', () => {
    expect(criticalPath([a, b, c, group, kid])).toEqual({ names: ['A', 'C', 'D'], days: 17 })
  })
  it('is empty without any dependency chain and tolerates cycles', () => {
    expect(criticalPath([a, makeTask({ name: 'X', exp_end_date: dt('2026-10-20') })])).toEqual({ names: [], days: 0 })
    const p = makeTask({ name: 'P', exp_start_date: dt('2026-10-01'), exp_end_date: dt('2026-10-02'), dependsOn: ['Q'] })
    const q = makeTask({ name: 'Q', exp_start_date: dt('2026-10-03'), exp_end_date: dt('2026-10-04'), dependsOn: ['P'] })
    const cp = criticalPath([p, q])
    expect(cp.names.length).toBe(2)
    expect(cp.days).toBe(4)
  })
})
