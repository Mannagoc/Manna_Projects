/**
 * DatePicker — react-day-picker in a popover with ClickUp quick options
 * (Today · Tomorrow · This weekend · Next week · No date) and an optional time.
 *
 * Props: `value: string | null` (Date `YYYY-MM-DD` or Datetime `YYYY-MM-DD HH:mm:ss`),
 * `onChange(next | null)`, `readOnly`, `withTime` (default true: Datetime output,
 * time input shown), `range` + `start` + `onRangeChange(start, due)` for the
 * start→due mode, `overdue` (red text), `placeholder`, `label` (aria), `size`.
 */
import { DayPicker, type ClassNames, type DateRange } from 'react-day-picker'
import { Calendar, CalendarClock, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { addDays as dfAddDays, nextMonday, nextSaturday } from 'date-fns'
import { addDays, dateOnly, formatDateSmart, parseDateTime, timePart, toDateString, toDatetime, today as todayStr } from '@/domain/dates'
import { cn } from '@/lib/cn'
import { Button, Popover, PopoverContent, PopoverTrigger, Tooltip } from '@/components/ui'
import { type PickerBaseProps, pickerEmptyIconClass, pickerStaticClass, pickerTriggerClass } from './pickerStyles'

export interface DatePickerProps extends PickerBaseProps {
  value: string | null | undefined
  onChange?: (next: string | null) => void
  /** Emit Datetime strings and show the time field (default true). false → Date `YYYY-MM-DD`. */
  withTime?: boolean
  /** Start→due range mode: `value` is the due date, `start` the start date. */
  range?: boolean
  start?: string | null
  onRangeChange?: (start: string | null, due: string | null) => void
  /** Render the date in red (caller decides: open task past due). */
  overdue?: boolean
  /** Render in amber (due today). */
  dueToday?: boolean
  placeholder?: string
  label?: string
  /** Show the clear (×) affordance in the trigger when a date is set (default false). */
  clearable?: boolean
}

export const calendarClassNames: Partial<ClassNames> = {
  root: 'rdp-root select-none text-sm',
  months: 'flex flex-col gap-3',
  month: 'flex flex-col gap-2',
  month_caption: 'flex h-8 items-center justify-center px-8 text-sm font-semibold text-text',
  caption_label: 'text-sm font-semibold',
  nav: 'absolute inset-x-0 top-0 flex h-8 items-center justify-between',
  button_previous: 'inline-flex size-7 items-center justify-center rounded-control text-text-2 hover:bg-bg-hover [&_svg]:size-4',
  button_next: 'inline-flex size-7 items-center justify-center rounded-control text-text-2 hover:bg-bg-hover [&_svg]:size-4',
  chevron: 'fill-current',
  month_grid: 'w-full border-collapse',
  weekdays: 'flex',
  weekday: 'w-8 text-center text-2xs font-medium uppercase text-text-3',
  weeks: 'flex flex-col gap-0.5',
  week: 'flex',
  day: 'relative size-8 p-0 text-center',
  day_button: 'size-8 rounded-md text-sm text-text hover:bg-bg-hover outline-none focus-visible:outline-2 focus-visible:outline-brand',
  today: 'font-semibold text-brand',
  outside: 'opacity-40',
  disabled: 'opacity-30',
  hidden: 'invisible',
  selected: '[&>button]:bg-brand [&>button]:text-brand-fg [&>button]:hover:bg-brand-hover',
  range_start: 'rounded-l-md bg-brand-soft',
  range_middle: 'bg-brand-soft [&>button]:bg-transparent [&>button]:text-text',
  range_end: 'rounded-r-md bg-brand-soft',
  footer: 'pt-2 text-xs text-text-3',
}

function toDate(value: string | null | undefined): Date | undefined {
  return parseDateTime(value) ?? undefined
}

export function DatePicker({
  value,
  onChange,
  readOnly,
  disabled,
  withTime = true,
  range = false,
  start,
  onRangeChange,
  overdue,
  dueToday,
  placeholder = 'No date',
  label = 'Due date',
  clearable = false,
  size = 'sm',
  className,
  'data-testid': testId,
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const today = todayStr()
  const selected = useMemo(() => toDate(value), [value])
  const startDate = useMemo(() => toDate(start), [start])
  const time = timePart(value) ?? ''

  const text = value ? formatDateSmart(value, today, withTime) : ''
  const startText = start ? formatDateSmart(start, today, false) : ''
  const fullText = range && start ? `${startText} → ${text || '…'}` : text

  const emit = (dateStr: string | null, nextTime: string | null) => {
    if (!onChange) return
    if (!dateStr) {
      onChange(null)
      return
    }
    onChange(withTime ? toDatetime(dateStr, nextTime) : dateStr)
  }

  const setDay = (d: Date | undefined) => {
    emit(d ? toDateString(d) : null, time || null)
    if (!withTime && d) setOpen(false)
  }

  const setRange = (r: DateRange | undefined) => {
    if (!onRangeChange) return
    const from = r?.from ? toDateString(r.from) : null
    const to = r?.to ? toDateString(r.to) : null
    onRangeChange(from ? (withTime ? toDatetime(from, null) : from) : null, to ? (withTime ? toDatetime(to, time || null) : to) : null)
  }

  const quick = (dateStr: string | null) => {
    if (range) {
      onRangeChange?.(start ?? null, dateStr ? (withTime ? toDatetime(dateStr, time || null) : dateStr) : null)
    } else {
      emit(dateStr, time || null)
    }
    setOpen(false)
  }

  const base = new Date()
  const quickOptions: Array<{ label: string; value: string | null; hint: string }> = [
    { label: 'Today', value: today, hint: formatDateSmart(today, today, false) },
    { label: 'Tomorrow', value: addDays(today, 1), hint: formatDateSmart(addDays(today, 1), today, false) },
    { label: 'This weekend', value: toDateString(nextSaturday(dfAddDays(base, -1))), hint: formatDateSmart(toDateString(nextSaturday(dfAddDays(base, -1))), today, false) },
    { label: 'Next week', value: toDateString(nextMonday(base)), hint: formatDateSmart(toDateString(nextMonday(base)), today, false) },
    { label: 'No date', value: null, hint: '' },
  ]

  const tone = overdue ? 'text-danger-fg' : dueToday ? 'text-warning-fg' : value ? 'text-text' : 'text-text-3'
  const content = value || (range && start) ? (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5 font-medium', tone)}>
      {withTime && time ? <CalendarClock className="shrink-0 opacity-70" /> : <Calendar className="shrink-0 opacity-70" />}
      <span className="truncate tnum">{fullText}</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5">
      <span className={pickerEmptyIconClass(size)}>
        <Calendar />
      </span>
      <span className="text-text-3">{placeholder}</span>
    </span>
  )

  if (readOnly || !onChange) {
    return (
      <span className={pickerStaticClass(size, className)} data-testid={testId} aria-label={`${label}: ${fullText || 'none'}`}>
        {content}
      </span>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content={overdue ? `${label}: overdue` : label} disabled={open}>
        <PopoverTrigger asChild disabled={disabled}>
          <button type="button" aria-label={`${label}: ${fullText || 'none'}`} className={cn(pickerTriggerClass(size), 'group', className)} data-testid={testId}>
            {content}
            {clearable && value && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Clear date"
                className="ml-0.5 hidden rounded-full text-text-3 hover:text-text group-hover:inline-flex"
                onClick={(e) => {
                  e.stopPropagation()
                  quick(null)
                }}
              >
                <X className="size-3" />
              </span>
            )}
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent unpadded className="w-auto" align="start">
        <div className="flex">
          <div className="flex w-36 flex-col gap-0.5 border-r border-border p-2">
            {quickOptions.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => quick(q.value)}
                className="flex h-7 items-center justify-between rounded-control px-2 text-sm text-text hover:bg-bg-hover"
              >
                <span>{q.label}</span>
                <span className="text-xs text-text-3">{q.hint}</span>
              </button>
            ))}
          </div>
          <div className="relative p-3">
            {range ? (
              <DayPicker
                mode="range"
                selected={{ from: startDate, to: selected }}
                onSelect={setRange}
                defaultMonth={selected ?? startDate ?? base}
                weekStartsOn={1}
                showOutsideDays
                classNames={calendarClassNames}
              />
            ) : (
              <DayPicker mode="single" selected={selected} onSelect={setDay} defaultMonth={selected ?? base} weekStartsOn={1} showOutsideDays classNames={calendarClassNames} />
            )}
            {withTime && (
              <div className="mt-2 flex items-center gap-2 border-t border-border pt-2">
                <label className="text-xs text-text-3" htmlFor={`${label}-time`}>
                  Time
                </label>
                <input
                  id={`${label}-time`}
                  type="time"
                  value={time}
                  disabled={!value}
                  onChange={(e) => {
                    const d = dateOnly(value)
                    if (d) emit(d, e.target.value || null)
                  }}
                  className="h-7 rounded-control border border-border bg-bg px-2 text-sm text-text outline-none focus:border-brand disabled:opacity-50"
                />
                {time && (
                  <Button size="xs" variant="ghost" onClick={() => emit(dateOnly(value), null)}>
                    Clear time
                  </Button>
                )}
                <Button size="xs" variant="primary" className="ml-auto" onClick={() => setOpen(false)}>
                  Done
                </Button>
              </div>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export default DatePicker
