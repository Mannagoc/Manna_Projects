/**
 * ExportButtons — Print · CSV · XLSX for a report. Hidden in print. The XLSX
 * handler is async (the xlsx library loads on first use) and shows a spinner;
 * failures surface as a toast.
 *
 * Props: `onPrint`, `onCsv`, `onXlsx` (may return a promise), `disabled?`,
 * `size?`, `className?`, `data-testid?`.
 */
import { FileSpreadsheet, FileText, Printer } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui'

export interface ExportButtonsProps {
  onPrint: () => void | Promise<void>
  onCsv: () => void
  onXlsx: () => void | Promise<void>
  disabled?: boolean
  size?: 'xs' | 'sm'
  className?: string
  'data-testid'?: string
}

export function ExportButtons({ onPrint, onCsv, onXlsx, disabled, size = 'sm', className, 'data-testid': testId }: ExportButtonsProps) {
  const [busy, setBusy] = useState<'xlsx' | 'print' | null>(null)
  const run = async (kind: 'xlsx' | 'print', fn: () => void | Promise<void>) => {
    setBusy(kind)
    try {
      await fn()
    } catch (e) {
      toast.error(errorMessage(e, 'Export failed'))
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className={cn('flex items-center gap-1', className)} data-no-print data-testid={testId}>
      <Button size={size} variant="ghost" leftIcon={<Printer />} onClick={() => void run('print', onPrint)} loading={busy === 'print'} disabled={disabled} data-testid={testId ? `${testId}-print` : undefined}>
        Print
      </Button>
      <Button size={size} variant="ghost" leftIcon={<FileText />} onClick={onCsv} disabled={disabled || busy !== null} data-testid={testId ? `${testId}-csv` : undefined}>
        CSV
      </Button>
      <Button size={size} variant="ghost" leftIcon={<FileSpreadsheet />} onClick={() => void run('xlsx', onXlsx)} loading={busy === 'xlsx'} disabled={disabled} data-testid={testId ? `${testId}-xlsx` : undefined}>
        XLSX
      </Button>
    </div>
  )
}

export default ExportButtons
