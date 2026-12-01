import { downloadBlob } from './dom'

/**
 * CSV export. `toCsv` is pure (unit-tested); `downloadCsv` triggers a browser
 * download with a UTF-8 BOM so Excel opens it with the right encoding.
 */

export type CsvColumn<T> = {
  header: string
  /** Property read from the row when `value` is not given. */
  key?: keyof T & string
  /** Custom cell value. */
  value?: (row: T, index: number) => unknown
}

export type CsvOptions = {
  /** Default ','. Use ';' for locales where Excel expects it. */
  delimiter?: string
  /** Default '\r\n'. */
  newline?: string
  /** Default true. */
  includeHeader?: boolean
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

/** Dates are written as local `YYYY-MM-DD HH:mm:ss` (time omitted at midnight). */
export function csvValueToString(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return ''
    const date = `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`
    const hasTime = value.getHours() || value.getMinutes() || value.getSeconds()
    return hasTime ? `${date} ${pad2(value.getHours())}:${pad2(value.getMinutes())}:${pad2(value.getSeconds())}` : date
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(csvValueToString).join('; ')
  return JSON.stringify(value)
}

/**
 * Quote a single cell. Also neutralises spreadsheet formula injection
 * (`=cmd()`, `@SUM`, `+…`, `-…` followed by a non-digit) by prefixing an apostrophe.
 */
export function csvEscape(value: unknown, delimiter = ','): string {
  let text = csvValueToString(value)
  // Neutralise spreadsheet formulas. A leading +/- is exempt only when the whole
  // cell is a plain number ("-5", "+3.2"); "+1 (555)" would still be evaluated.
  if (typeof value === 'string' && /^[=@\t\r]|^[+-](?!\d*\.?\d+$)/.test(text)) {
    text = `'${text}`
  }
  const needsQuotes =
    text.includes(delimiter) ||
    text.includes('"') ||
    text.includes('\n') ||
    text.includes('\r') ||
    /^\s|\s$/.test(text)
  return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text
}

/** Build a CSV string from rows and column definitions. */
export function toCsv<T>(
  rows: readonly T[],
  columns: readonly CsvColumn<T>[],
  options: CsvOptions = {},
): string {
  const { delimiter = ',', newline = '\r\n', includeHeader = true } = options
  const lines: string[] = []
  if (includeHeader) {
    lines.push(columns.map((c) => csvEscape(c.header, delimiter)).join(delimiter))
  }
  rows.forEach((row, index) => {
    const cells = columns.map((col) => {
      const raw = col.value ? col.value(row, index) : col.key ? (row as Record<string, unknown>)[col.key] : ''
      return csvEscape(raw, delimiter)
    })
    lines.push(cells.join(delimiter))
  })
  return lines.join(newline)
}

/** Download a CSV string as a file (adds `.csv` and a UTF-8 BOM). */
export function downloadCsv(filename: string, csv: string): void {
  const name = /\.csv$/i.test(filename) ? filename : `${filename}.csv`
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' })
  downloadBlob(name, blob)
}
