import * as ToggleGroupPrimitive from '@radix-ui/react-toggle-group'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import type { UiSize } from './types'

export type SegmentedOption<V extends string = string> = {
  value: V
  label?: ReactNode
  icon?: ReactNode
  disabled?: boolean
  /** Tooltip / accessible name (required for icon-only options). */
  title?: string
}

export type SegmentedControlProps<V extends string = string> = {
  options: SegmentedOption<V>[]
  value: V
  onValueChange: (value: V) => void
  size?: UiSize
  disabled?: boolean
  fullWidth?: boolean
  className?: string
  'aria-label'?: string
  'data-testid'?: string
}

const sizeClass: Record<UiSize, string> = {
  xs: 'h-5 px-1.5 text-xs [&_svg]:size-3',
  sm: 'h-6 px-2 text-sm [&_svg]:size-3.5',
  md: 'h-7 px-2.5 text-base [&_svg]:size-4',
}

/** Single-select segmented control (Radix ToggleGroup). Selection cannot be cleared. */
export function SegmentedControl<V extends string = string>({
  options,
  value,
  onValueChange,
  size = 'sm',
  disabled,
  fullWidth,
  className,
  'aria-label': ariaLabel,
  'data-testid': testId,
}: SegmentedControlProps<V>) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value}
      onValueChange={(next) => {
        if (next) onValueChange(next as V)
      }}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn('inline-flex items-center gap-0.5 rounded-control border border-border bg-bg-subtle p-0.5', fullWidth && 'flex w-full', className)}
      data-testid={testId}
    >
      {options.map((option) => (
        <ToggleGroupPrimitive.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          title={option.title}
          aria-label={option.title ?? (typeof option.label === 'string' ? option.label : undefined)}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-sm font-medium text-text-2 outline-none transition-colors',
            'hover:text-text focus-visible:outline-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-50',
            'data-[state=on]:bg-bg-elevated data-[state=on]:text-text data-[state=on]:shadow-xs',
            sizeClass[size],
            fullWidth && 'flex-1',
          )}
        >
          {option.icon}
          {option.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  )
}
