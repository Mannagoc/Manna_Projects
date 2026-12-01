/**
 * PriorityPicker — ClickUp flag. Props: `value: TaskPriority | null`,
 * `onChange(next | null)`, `readOnly`, `size`, `showLabel` (default false:
 * flag only, label in the tooltip).
 */
import { Flag, FlagOff } from 'lucide-react'
import type { TaskPriority } from '@/domain/types'
import { PRIORITIES, PRIORITY_BY_VALUE } from '@/domain/constants'
import { cn } from '@/lib/cn'
import { priorityColor } from '@/lib/colors'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Tooltip } from '@/components/ui'
import { type PickerBaseProps, pickerStaticClass, pickerTriggerClass } from './pickerStyles'

export interface PriorityPickerProps extends PickerBaseProps {
  value: TaskPriority | null | undefined
  onChange?: (next: TaskPriority | null) => void
  showLabel?: boolean
  /** Allow clearing to "No priority" (default true). */
  allowNone?: boolean
}

export function PriorityFlag({ value, className }: { value: TaskPriority | null | undefined; className?: string }) {
  if (!value) return <Flag className={cn('text-text-3', className)} strokeWidth={1.75} />
  const color = priorityColor(value)
  return <Flag className={className} style={{ color, fill: color }} strokeWidth={1.75} />
}

export function priorityLabel(value: TaskPriority | null | undefined): string {
  return value ? (PRIORITY_BY_VALUE[value]?.label ?? value) : 'No priority'
}

export function PriorityPicker({ value, onChange, readOnly, disabled, size = 'sm', showLabel = false, allowNone = true, className, 'data-testid': testId }: PriorityPickerProps) {
  const label = priorityLabel(value)
  if (readOnly || !onChange) {
    return (
      <Tooltip content={label}>
        <span className={pickerStaticClass(size, className)} data-testid={testId} aria-label={`Priority: ${label}`}>
          <PriorityFlag value={value} />
          {showLabel && <span className="truncate">{label}</span>}
        </span>
      </Tooltip>
    )
  }
  return (
    <DropdownMenu>
      <Tooltip content={label}>
        <DropdownMenuTrigger asChild disabled={disabled}>
          <button type="button" aria-label={`Priority: ${label}`} className={pickerTriggerClass(size, className)} data-testid={testId}>
            <PriorityFlag value={value} />
            {showLabel && <span className="truncate">{label}</span>}
          </button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent className="min-w-[160px]">
        {PRIORITIES.map((p) => (
          <DropdownMenuItem key={p.value} onSelect={() => onChange(p.value)} icon={<PriorityFlag value={p.value} />} hint={p.value === value ? '✓' : undefined}>
            {p.label}
          </DropdownMenuItem>
        ))}
        {allowNone && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onChange(null)} icon={<FlagOff />}>
              Clear
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default PriorityPicker
