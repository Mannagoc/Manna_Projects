/**
 * `useReportSort(columns, initial)` — sort state for a ReportTable: `sort`,
 * `onSort(key)` (toggles through the column's default direction, then
 * flips) and `apply(rows)` which orders rows with `sortRows`.
 */
import { useCallback, useState } from 'react'
import { type SortState, type SortableColumn, sortRows, toggleSort } from './reportSort'

export function useReportSort<T>(columns: readonly SortableColumn<T>[], initial: SortState | null = null) {
  const [sort, setSort] = useState<SortState | null>(initial)
  const onSort = useCallback(
    (key: string) => {
      const col = columns.find((c) => c.key === key)
      setSort((prev) => toggleSort(prev, key, col?.defaultDir))
    },
    [columns],
  )
  const apply = useCallback((rows: readonly T[]) => sortRows(rows, columns, sort), [columns, sort])
  return { sort, onSort, apply }
}
