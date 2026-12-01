/**
 * EstimatePicker — hours estimate typed as "2h 30m", "2.5h", "90m" or "2:30".
 * Props: `value: number` (hours), `onChange(hours)`, `readOnly`, `size`,
 * `placeholder`, `label`.
 */
import { Hourglass } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import { formatHours } from '@/domain/format'
import { cn } from '@/lib/cn'
import { Button, Popover, PopoverContent, PopoverTrigger, Tooltip } from '@/components/ui'
import { type PickerBaseProps, pickerEmptyIconClass, pickerStaticClass, pickerTriggerClass } from './pickerStyles'

export interface EstimatePickerProps extends PickerBaseProps {
  value: number | null | undefined
  onChange?: (hours: number) => void
  placeholder?: string
  label?: string
}

/** "2h 30m" | "2.5h" | "90m" | "2:30" | "2" → hours (null when unparseable). */
export function parseEstimate(text: string): number | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!s) return 0
  const colon = /^(\d+):(\d{1,2})$/.exec(s)
  if (colon) return Number(colon[1]) + Number(colon[2]) / 60
  let hours = 0
  let matched = false
  const re = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|d|day|days)?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s)) !== null) {
    if (!m[0].trim()) break
    matched = true
    const n = Number(m[1])
    const unit = m[2] ?? 'h'
    if (unit.startsWith('d')) hours += n * 8
    else if (unit.startsWith('m')) hours += n / 60
    else hours += n
  }
  if (!matched) return null
  return Math.round(hours * 100) / 100
}

const PRESETS = [0.5, 1, 2, 4, 8, 16]

export function EstimatePicker({ value, onChange, readOnly, disabled, size = 'sm', placeholder = 'Estimate', label = 'Time estimate', className, 'data-testid': testId }: EstimatePickerProps) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(false)
  const hours = Number(value ?? 0)
  const display = hours > 0 ? formatHours(hours) : ''

  const content = display ? (
    <span className="inline-flex items-center gap-1.5 text-text">
      <Hourglass className="shrink-0 opacity-70" />
      <span className="tnum">{display}</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5">
      <span className={pickerEmptyIconClass(size)}>
        <Hourglass />
      </span>
      <span className="text-text-3">{placeholder}</span>
    </span>
  )

  if (readOnly || !onChange) {
    return (
      <span className={pickerStaticClass(size, className)} data-testid={testId} aria-label={`${label}: ${display || 'none'}`}>
        {content}
      </span>
    )
  }

  const commit = () => {
    const parsed = parseEstimate(text)
    if (parsed === null) {
      setInvalid(true)
      return
    }
    onChange(parsed)
    setOpen(false)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit()
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setText(display)
          setInvalid(false)
        }
      }}
    >
      <Tooltip content={label} disabled={open}>
        <PopoverTrigger asChild disabled={disabled}>
          <button type="button" aria-label={`${label}: ${display || 'none'}`} className={pickerTriggerClass(size, className)} data-testid={testId}>
            {content}
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent className="w-[240px]" align="start">
        <p className="mb-1.5 text-xs font-medium text-text-2">{label}</p>
        <input
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setInvalid(false)
          }}
          onKeyDown={onKeyDown}
          placeholder="e.g. 2h 30m"
          aria-invalid={invalid || undefined}
          className={cn(
            'h-7 w-full rounded-control border border-border bg-bg px-2 text-sm text-text outline-none focus:border-brand focus:ring-2 focus:ring-brand/20',
            invalid && 'border-danger',
          )}
        />
        {invalid && <p className="mt-1 text-xs text-danger-fg">Use hours and minutes, like “1h 30m”.</p>}
        <div className="mt-2 flex flex-wrap gap-1">
          {PRESETS.map((h) => (
            <Button
              key={h}
              size="xs"
              variant={hours === h ? 'primary' : 'secondary'}
              onClick={() => {
                onChange(h)
                setOpen(false)
              }}
            >
              {formatHours(h)}
            </Button>
          ))}
        </div>
        <div className="mt-2 flex justify-between">
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              onChange(0)
              setOpen(false)
            }}
          >
            Clear
          </Button>
          <Button size="xs" variant="primary" onClick={commit}>
            Save
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export default EstimatePicker
