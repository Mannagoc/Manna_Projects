/**
 * ProgressPicker — 0–100 in steps of 5. Props: `value: number`, `onChange(next)`,
 * `readOnly`, `size`, `showBar` (default true: mini bar + percentage).
 */
import { useState } from 'react'
import { cn } from '@/lib/cn'
import { Button, Popover, PopoverContent, PopoverTrigger, ProgressBar, Tooltip } from '@/components/ui'
import { type PickerBaseProps, pickerStaticClass, pickerTriggerClass } from './pickerStyles'

export interface ProgressPickerProps extends PickerBaseProps {
  value: number | null | undefined
  onChange?: (next: number) => void
  showBar?: boolean
}

const STEP = 5
const QUICK = [0, 25, 50, 75, 100]

function clamp(n: number): number {
  const v = Math.round(n / STEP) * STEP
  return Math.min(100, Math.max(0, v))
}

export function ProgressPicker({ value, onChange, readOnly, disabled, size = 'sm', showBar = true, className, 'data-testid': testId }: ProgressPickerProps) {
  const pct = Math.min(100, Math.max(0, Number(value ?? 0)))
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(pct)

  const content = (
    <span className={cn('inline-flex items-center gap-2', size === 'xs' ? 'w-20' : 'w-24')}>
      {showBar && <ProgressBar value={pct} size="xs" className="min-w-0 flex-1" label="Task progress" />}
      <span className={cn('shrink-0 tnum', pct >= 100 ? 'text-success-fg' : 'text-text-2')}>{Math.round(pct)}%</span>
    </span>
  )

  if (readOnly || !onChange) {
    return (
      <span className={pickerStaticClass(size, className)} data-testid={testId} aria-label={`Progress: ${Math.round(pct)}%`}>
        {content}
      </span>
    )
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setDraft(pct)
      }}
    >
      <Tooltip content={`Progress: ${Math.round(pct)}%`} disabled={open}>
        <PopoverTrigger asChild disabled={disabled}>
          <button type="button" aria-label={`Progress: ${Math.round(pct)}%`} className={pickerTriggerClass(size, className)} data-testid={testId}>
            {content}
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent className="w-[240px]" align="start">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-text-2">Progress</p>
          <span className="text-sm font-semibold tnum">{draft}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={STEP}
          value={draft}
          onChange={(e) => setDraft(clamp(Number(e.target.value)))}
          onPointerUp={() => onChange(draft)}
          onKeyUp={() => onChange(draft)}
          aria-label="Progress"
          className="mt-2 w-full accent-brand"
        />
        <div className="mt-2 flex flex-wrap gap-1">
          {QUICK.map((q) => (
            <Button
              key={q}
              size="xs"
              variant={pct === q ? 'primary' : 'secondary'}
              onClick={() => {
                setDraft(q)
                onChange(q)
                setOpen(false)
              }}
            >
              {q}%
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export default ProgressPicker
