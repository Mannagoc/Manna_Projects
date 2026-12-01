import { csvEscape, csvValueToString, downloadCsv, toCsv } from '../csv'

type Row = { subject: string; hours: number; due: Date | null; tags: string[]; note?: string }

const rows: Row[] = [
  { subject: 'Inspect seals', hours: 2.5, due: new Date(2026, 9, 24), tags: ['urgent', 'maintenance'] },
  { subject: 'Say "hi", then leave', hours: 0, due: null, tags: [], note: 'multi\nline' },
]

describe('csv.toCsv', () => {
  it('writes a header and escapes quotes, delimiters and newlines', () => {
    const csv = toCsv(rows, [
      { header: 'Subject', key: 'subject' },
      { header: 'Hours', key: 'hours' },
      { header: 'Due', key: 'due' },
      { header: 'Tags', value: (r) => r.tags },
      { header: 'Note', key: 'note' },
    ])
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('Subject,Hours,Due,Tags,Note')
    expect(lines[1]).toBe('Inspect seals,2.5,2026-10-24,urgent; maintenance,')
    expect(lines[2]).toBe('"Say ""hi"", then leave",0,,,"multi\nline"')
  })

  it('supports a custom delimiter and no header', () => {
    const csv = toCsv(rows.slice(0, 1), [{ header: 'A', key: 'subject' }, { header: 'B', key: 'hours' }], { delimiter: ';', includeHeader: false, newline: '\n' })
    expect(csv).toBe('Inspect seals;2.5')
  })

  it('neutralises formula injection in string cells only', () => {
    expect(csvEscape('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvEscape('@cmd')).toBe("'@cmd")
    expect(csvEscape('+1 (555)')).toBe("'+1 (555)")
    expect(csvEscape('-5')).toBe('-5')
    expect(csvEscape(-5)).toBe('-5')
  })

  it('formats values', () => {
    expect(csvValueToString(null)).toBe('')
    expect(csvValueToString(undefined)).toBe('')
    expect(csvValueToString(true)).toBe('true')
    expect(csvValueToString(new Date(2026, 0, 5, 9, 30))).toBe('2026-01-05 09:30:00')
    expect(csvValueToString({ a: 1 })).toBe('{"a":1}')
    expect(csvValueToString(Number.NaN)).toBe('')
  })
})

describe('csv.downloadCsv', () => {
  it('creates a blob link with a BOM and clicks it', () => {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:csv')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      downloadCsv('report', 'a,b')
      expect(createObjectURL).toHaveBeenCalledTimes(1)
      const blob = createObjectURL.mock.calls[0]?.[0] as Blob
      expect(blob.type).toContain('text/csv')
      expect(blob.size).toBe('﻿a,b'.length + 2) // BOM is 3 bytes in UTF-8
      expect(click).toHaveBeenCalledTimes(1)
    } finally {
      click.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})
