import { describe, expect, it } from 'vitest'
import { compareSortValues, sortRows, toggleSort, type SortableColumn } from '../reportSort'

interface Row {
  id: string
  n: number | null
  s: string | null
}

const rows: Row[] = [
  { id: 'a', n: 3, s: 'Grinder 10' },
  { id: 'b', n: null, s: 'autoclave' },
  { id: 'c', n: 1, s: 'Grinder 2' },
  { id: 'd', n: 3, s: null },
]

const columns: SortableColumn<Row>[] = [
  { key: 'n', sortValue: (r) => r.n, defaultDir: 'desc' },
  { key: 's', sortValue: (r) => r.s },
  { key: 'plain' },
]

describe('compareSortValues', () => {
  it('compares numbers numerically and strings naturally, case-insensitive', () => {
    expect(compareSortValues(2, 10)).toBeLessThan(0)
    expect(compareSortValues('Grinder 2', 'Grinder 10')).toBeLessThan(0)
    expect(compareSortValues('autoclave', 'Grinder')).toBeLessThan(0)
  })
  it('puts empty values last', () => {
    expect(compareSortValues(null, 1)).toBeGreaterThan(0)
    expect(compareSortValues(1, undefined)).toBeLessThan(0)
    expect(compareSortValues(null, null)).toBe(0)
    expect(compareSortValues(Number.NaN, 0)).toBeGreaterThan(0)
  })
})

describe('sortRows', () => {
  it('sorts ascending with empties last and ties kept in input order', () => {
    expect(sortRows(rows, columns, { key: 'n', dir: 'asc' }).map((r) => r.id)).toEqual(['c', 'a', 'd', 'b'])
  })
  it('sorts descending but still keeps empties last', () => {
    expect(sortRows(rows, columns, { key: 'n', dir: 'desc' }).map((r) => r.id)).toEqual(['a', 'd', 'c', 'b'])
  })
  it('sorts strings naturally', () => {
    expect(sortRows(rows, columns, { key: 's', dir: 'asc' }).map((r) => r.id)).toEqual(['b', 'c', 'a', 'd'])
  })
  it('returns a copy in input order without a sort or for an unsortable column', () => {
    const copy = sortRows(rows, columns, null)
    expect(copy).toEqual(rows)
    expect(copy).not.toBe(rows)
    expect(sortRows(rows, columns, { key: 'plain', dir: 'asc' })).toEqual(rows)
    expect(sortRows(rows, columns, { key: 'missing', dir: 'asc' })).toEqual(rows)
  })
})

describe('toggleSort', () => {
  it('starts a new column in its default direction and flips on repeat', () => {
    const first = toggleSort(null, 'n', 'desc')
    expect(first).toEqual({ key: 'n', dir: 'desc' })
    expect(toggleSort(first, 'n', 'desc')).toEqual({ key: 'n', dir: 'asc' })
    expect(toggleSort({ key: 'n', dir: 'asc' }, 's')).toEqual({ key: 's', dir: 'asc' })
  })
})
