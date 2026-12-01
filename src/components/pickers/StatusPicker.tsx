/**
 * StatusPicker — ClickUp-style status pill.
 *
 * Props: `value: TaskStatus`, `onChange(next)`, `readOnly` (static pill),
 * `size`, `variant` ('pill' = solid coloured pill, 'dot' = coloured dot + label),
 * `includeOverdue` (Overdue is server-set; hidden from the menu by default).
 */
import { Check } from 'lucide-react'
import type { TaskStatus } from '@/domain/types'
import { STATUS_BY_VALUE, TASK_STATUSES, isClosedStatus } from '@/domain/constants'
import { cn } from '@/lib/cn'
import { statusColor } from '@/lib/colors'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui'
import { type PickerBaseProps, type PickerSize } from './pickerStyles'

export interface StatusPickerProps extends PickerBaseProps {
  value: TaskStatus
  onChange?: (next: TaskStatus) => void
  variant?: 'pill' | 'dot'
  /** Offer the Overdue status in the menu (normally the scheduler sets it). Default false. */
  includeOverdue?: boolean
  /** Show the label text next to the colour (default true). */
  showLabel?: boolean
}

const pillSize: Record<PickerSize, string> = {
  xs: 'h-5 px-1.5 text-2xs',
  sm: 'h-6 px-2 text-xs',
  md: 'h-7 px-2.5 text-sm',
}

export function StatusPill({ value, size = 'sm', variant = 'pill', showLabel = true, className }: { value: TaskStatus; size?: PickerSize; variant?: 'pill' | 'dot'; showLabel?: boolean; className?: string }) {
  const def = STATUS_BY_VALUE[value]
  const color = statusColor(value)
  if (variant === 'dot') {
    return (
      <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap font-medium', size === 'xs' ? 'text-xs' : 'text-sm', className)}>
        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
        {showLabel && <span className="truncate">{def?.label ?? value}</span>}
      </span>
    )
  }
  return (
    <span
      className={cn('inline-flex shrink-0 items-center whitespace-nowrap rounded-sm font-semibold uppercase tracking-wide text-white', pillSize[size], className)}
      style={{ backgroundColor: color }}
    >
      {showLabel ? (def?.label ?? value) : ''}
    </span>
  )
}

export function StatusPicker({ value, onChange, readOnly, disabled, size = 'sm', variant = 'pill', includeOverdue = false, showLabel = true, className, 'data-testid': testId }: StatusPickerProps) {
  if (readOnly || !onChange) {
    return <StatusPill value={value} size={size} variant={variant} showLabel={showLabel} className={className} data-testid={testId} />
  }
  const options = TASK_STATUSES.filter((s) => includeOverdue || s.value !== 'Overdue' || s.value === value)
  const open = options.filter((s) => !isClosedStatus(s.value))
  const closed = options.filter((s) => isClosedStatus(s.value))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <button
          type="button"
          aria-label={`Status: ${STATUS_BY_VALUE[value]?.label ?? value}`}
          className={cn('inline-flex shrink-0 rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand', 'transition-[filter] hover:brightness-95 disabled:opacity-50', className)}
          data-testid={testId}
        >
          <StatusPill value={value} size={size} variant={variant} showLabel={showLabel} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-[200px]">
        <DropdownMenuLabel>Active</DropdownMenuLabel>
        {open.map((s) => (
          <DropdownMenuItem key={s.value} onSelect={() => onChange(s.value)} icon={<span className="size-2.5 rounded-full" style={{ backgroundColor: statusColor(s.value) }} />}>
            <span className="flex items-center justify-between gap-2">
              <span>{s.label}</span>
              {s.value === value && <Check className="size-3.5 text-brand" />}
            </span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Closed</DropdownMenuLabel>
        {closed.map((s) => (
          <DropdownMenuItem key={s.value} onSelect={() => onChange(s.value)} icon={<span className="size-2.5 rounded-full" style={{ backgroundColor: statusColor(s.value) }} />}>
            <span className="flex items-center justify-between gap-2">
              <span>{s.label}</span>
              {s.value === value && <Check className="size-3.5 text-brand" />}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default StatusPicker
