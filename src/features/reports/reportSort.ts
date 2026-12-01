/**
 * Column sorting for the report tables (pure, unit-tested). A column declares
 * `sortValue(row)`; `sortRows` orders rows by it with empty values always
 * last, and `toggleSort` cycles the direction when the same header is clicked.
 */

export type ReportSortDir = 'asc' | 'desc'

export interface SortState {
  key: string
  dir: ReportSortDir
}

export type SortValue = string | number | null | undefined

export interface SortableColumn<T> {
  key: string
  /** Value the column sorts by; omit for an unsortable column. */
  sortValue?: (row: T) => SortValue
  /** Direction used the first time the header is clicked (numbers usually `desc`). */
  defaultDir?: ReportSortDir
}

function isEmpty(v: SortValue): v is null | undefined {
  return v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))
}

/** Compare two sort values (`asc` order); empty values compare after everything. */
export function compareSortValues(a: SortValue, b: SortValue): number {
  const ea = isEmpty(a)
  const eb = isEmpty(b)
  if (ea && eb) return 0
  if (ea) return 1
  if (eb) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  const sa = String(a)
  const sb = String(b)
  return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' })
}

/** Stable sort by the column named in `sort`; rows are returned as-is when nothing sorts. */
export function sortRows<T>(rows: readonly T[], columns: readonly SortableColumn<T>[], sort: SortState | null | undefined): T[] {
  if (!sort) return [...rows]
  const column = columns.find((c) => c.key === sort.key)
  const value = column?.sortValue
  if (!value) return [...rows]
  const sign = sort.dir === 'desc' ? -1 : 1
  return rows
    .map((row, index) => ({ row, index, v: value(row) }))
    .sort((a, b) => {
      // Empty values stay last in both directions.
      const ea = isEmpty(a.v)
      const eb = isEmpty(b.v)
      if (ea !== eb) return ea ? 1 : -1
      const c = compareSortValues(a.v, b.v) * sign
      return c !== 0 ? c : a.index - b.index
    })
    .map((x) => x.row)
}

/** Next sort state after a header click: new column → its default direction; same column → flip. */
export function toggleSort(prev: SortState | null | undefined, key: string, defaultDir: ReportSortDir = 'asc'): SortState {
  if (prev && prev.key === key) return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
  return { key, dir: defaultDir }
}
