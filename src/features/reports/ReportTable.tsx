/**
 * ReportTable — compact, sortable data table shared by the report tabs and
 * the project report. Headers with a `sortValue` are buttons (click to sort,
 * click again to flip); numeric columns use `align: 'right'` and tabular
 * numerals. Rows become keyboard-reachable buttons when `onRowClick` is set.
 * The `print-table` class gives it borders in print (src/styles/print.css).
 *
 * Props: `columns: ReportColumn<T>[]`, `rows`, `rowKey(row)`, `sort`,
 * `onSort(key)`, `onRowClick?(row)`, `footer?` (a <tr>), `caption?`,
 * `empty?` (shown when there are no rows), `data-testid?`. Pair it with
 * `useReportSort` for the sort state.
 */
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import type { ReportSortDir, SortState, SortableColumn } from './reportSort'

export interface ReportColumn<T> extends SortableColumn<T> {
  label: ReactNode
  /** Column alignment; numbers are `right`. */
  align?: 'left' | 'right' | 'center'
  width?: number | string
  render: (row: T) => ReactNode
  /** Extra classes on the body cells. */
  className?: string
  /** Accessible / export label when `label` is not plain text. */
  title?: string
}

export interface ReportTableProps<T> {
  columns: ReportColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  sort?: SortState | null
  onSort?: (key: string) => void
  onRowClick?: (row: T) => void
  rowClassName?: (row: T) => string | undefined
  footer?: ReactNode
  caption?: string
  empty?: ReactNode
  className?: string
  'data-testid'?: string
}

const alignClass = { left: 'text-left', right: 'text-right', center: 'text-center' } as const

function SortIcon({ dir }: { dir: ReportSortDir | null }) {
  if (dir === 'asc') return <ArrowUp className="size-3" aria-hidden="true" />
  if (dir === 'desc') return <ArrowDown className="size-3" aria-hidden="true" />
  return <ArrowUpDown className="size-3 opacity-0 transition-opacity group-hover:opacity-60" aria-hidden="true" />
}

export function ReportTable<T>({ columns, rows, rowKey, sort, onSort, onRowClick, rowClassName, footer, caption, empty, className, 'data-testid': testId }: ReportTableProps<T>) {
  const onRowKey = (row: T) => (e: KeyboardEvent<HTMLTableRowElement>) => {
    if (e.target !== e.currentTarget || !onRowClick) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onRowClick(row)
    }
  }
  return (
    <div className={cn('w-full overflow-x-auto', className)} data-testid={testId}>
      <table className="print-table w-full border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-border text-xs text-text-3">
            {columns.map((c) => {
              const sortable = !!c.sortValue && !!onSort
              const active = sort?.key === c.key ? sort.dir : null
              const align = alignClass[c.align ?? 'left']
              return (
                <th
                  key={c.key}
                  scope="col"
                  style={{ width: c.width }}
                  aria-sort={active ? (active === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn('h-8 whitespace-nowrap px-2 font-medium', align)}
                >
                  {sortable ? (
                    <button
                      type="button"
                      onClick={() => onSort(c.key)}
                      title={c.title}
                      className={cn(
                        'group inline-flex max-w-full items-center gap-1 rounded-sm outline-none hover:text-text focus-visible:outline-2 focus-visible:outline-brand',
                        c.align === 'right' && 'flex-row-reverse',
                        active && 'text-text',
                      )}
                    >
                      <span className="truncate">{c.label}</span>
                      <SortIcon dir={active} />
                    </button>
                  ) : (
                    <span title={c.title}>{c.label}</span>
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && empty ? (
            <tr>
              <td colSpan={columns.length} className="px-2 py-6 text-center text-sm text-text-3">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick ? onRowKey(row) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                className={cn('border-b border-border last:border-b-0', onRowClick && 'cursor-pointer row-hover focus-visible:outline-2 focus-visible:outline-brand', rowClassName?.(row))}
                data-row={rowKey(row)}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn('h-9 px-2 align-middle', alignClass[c.align ?? 'left'], c.align === 'right' && 'tnum', c.className)}>
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
        {footer && <tfoot className="border-t border-border-strong text-xs font-medium text-text">{footer}</tfoot>}
      </table>
    </div>
  )
}

export default ReportTable
