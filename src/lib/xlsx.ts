import { downloadBlob } from './dom'

/**
 * XLSX export. The `xlsx` package (~400 kB) is loaded on first use via a
 * dynamic import so it never lands in the main bundle.
 */

export type XlsxColumn<T> = {
  header: string
  key?: keyof T & string
  value?: (row: T, index: number) => unknown
  /** Column width in characters. */
  width?: number
}

export type XlsxSheet<T = Record<string, unknown>> = {
  /** Sheet tab name (sanitised to Excel's rules: ≤31 chars, no []:*?/\ ). */
  name: string
  rows: readonly T[]
  /** When omitted, every own property of the first row becomes a column. */
  columns?: readonly XlsxColumn<T>[]
}

type CellValue = string | number | boolean | Date | null

const INVALID_SHEET_CHARS = /[[\]:*?/\\]/g

export function sanitizeSheetName(name: string, taken: Set<string> = new Set()): string {
  let base = name.replace(INVALID_SHEET_CHARS, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet'
  let candidate = base
  let i = 2
  while (taken.has(candidate.toLowerCase())) {
    const suffix = ` (${i++})`
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`
  }
  base = candidate
  taken.add(base.toLowerCase())
  return base
}

function toCell(value: unknown): CellValue {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean' || typeof value === 'string') return value
  if (Array.isArray(value)) return value.map((v) => (v === null || v === undefined ? '' : String(v))).join('; ')
  return JSON.stringify(value)
}

function sheetToAoa<T>(sheet: XlsxSheet<T>): { aoa: CellValue[][]; widths: number[] } {
  const columns: readonly XlsxColumn<T>[] =
    sheet.columns ??
    (sheet.rows.length > 0
      ? Object.keys(sheet.rows[0] as Record<string, unknown>).map((key) => ({ header: key, key: key as keyof T & string }))
      : [])
  const header = columns.map((c) => c.header)
  const body = sheet.rows.map((row, index) =>
    columns.map((col) => {
      const raw = col.value ? col.value(row, index) : col.key ? (row as Record<string, unknown>)[col.key] : null
      return toCell(raw)
    }),
  )
  const widths = columns.map((col, i) => {
    if (col.width) return col.width
    let max = col.header.length
    for (const r of body) {
      const v = r[i]
      const len = v === null ? 0 : v instanceof Date ? 19 : String(v).length
      if (len > max) max = len
    }
    return Math.min(60, Math.max(8, max + 2))
  })
  return { aoa: [header, ...body], widths }
}

/** Build an .xlsx Blob (lazy-loads the xlsx library). */
export async function buildXlsxBlob(sheets: readonly XlsxSheet<never>[] | readonly XlsxSheet[]): Promise<Blob> {
  const XLSX = await import('xlsx')
  const workbook = XLSX.utils.book_new()
  const taken = new Set<string>()
  const list = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [] }]
  for (const sheet of list as readonly XlsxSheet[]) {
    const { aoa, widths } = sheetToAoa(sheet)
    const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true })
    ws['!cols'] = widths.map((wch) => ({ wch }))
    if (aoa.length > 1) ws['!autofilter'] = { ref: ws['!ref'] ?? 'A1' }
    XLSX.utils.book_append_sheet(workbook, ws, sanitizeSheetName(sheet.name, taken))
  }
  const data: ArrayBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array', cellDates: true })
  return new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

/** Download one or more sheets as an .xlsx workbook. */
export async function downloadXlsx(filename: string, sheets: readonly XlsxSheet<never>[] | readonly XlsxSheet[]): Promise<void> {
  const name = /\.xlsx$/i.test(filename) ? filename : `${filename}.xlsx`
  const blob = await buildXlsxBlob(sheets)
  downloadBlob(name, blob)
}
