/** Shared class lists for picker triggers, static (read-only) chips and cmdk lists. */
import { cn } from '@/lib/cn'

export type PickerSize = 'xs' | 'sm' | 'md'

export interface PickerBaseProps {
  /** Members: render a static ClickUp-style chip instead of a trigger. */
  readOnly?: boolean
  disabled?: boolean
  size?: PickerSize
  className?: string
  'data-testid'?: string
}

const sizeClass: Record<PickerSize, string> = {
  xs: 'h-6 px-1 text-xs gap-1 [&_svg]:size-3.5',
  sm: 'h-7 px-1.5 text-sm gap-1.5 [&_svg]:size-4',
  md: 'h-8 px-2 text-base gap-1.5 [&_svg]:size-4',
}

/** Ghost trigger that looks like a plain value until hovered (ClickUp cells). */
export function pickerTriggerClass(size: PickerSize = 'sm', extra?: string): string {
  return cn(
    'inline-flex max-w-full min-w-0 shrink-0 items-center whitespace-nowrap rounded-control text-text-2 outline-none select-none',
    'transition-colors duration-100 hover:bg-bg-hover hover:text-text data-[state=open]:bg-bg-hover data-[state=open]:text-text',
    'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-50',
    sizeClass[size],
    extra,
  )
}

/** Static value (members): same metrics as the trigger without hover affordance. */
export function pickerStaticClass(size: PickerSize = 'sm', extra?: string): string {
  return cn('inline-flex max-w-full min-w-0 shrink-0 items-center whitespace-nowrap rounded-control text-text-2', sizeClass[size], extra)
}

/** Dashed placeholder icon box (ClickUp "set value" affordance). */
export function pickerEmptyIconClass(size: PickerSize = 'sm'): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center rounded-full border border-dashed border-border-strong text-text-3',
    size === 'xs' ? 'size-5 [&_svg]:size-3' : size === 'sm' ? 'size-6 [&_svg]:size-3.5' : 'size-7 [&_svg]:size-4',
  )
}

// ---------------------------------------------------------------------------
// cmdk (command list) styling — cmdk ships no styles
// ---------------------------------------------------------------------------

export const commandRootClass = 'flex min-w-0 flex-col outline-none'
export const commandInputWrapClass = 'flex h-9 items-center gap-2 border-b border-border px-3 text-text-3 [&_svg]:size-4 [&_svg]:shrink-0'
export const commandInputClass = 'h-full w-full min-w-0 bg-transparent text-sm text-text outline-none placeholder:text-text-3'
export const commandListClass = 'max-h-[320px] overflow-y-auto overscroll-contain p-1'
export const commandEmptyClass = 'px-3 py-6 text-center text-sm text-text-3'
export const commandGroupClass =
  '[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-text-3'
export const commandItemClass =
  'relative flex min-h-7 w-full cursor-default select-none items-center gap-2 rounded-md px-2 py-1 text-sm text-text outline-none ' +
  'data-[selected=true]:bg-bg-hover data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-text-2'
export const commandSeparatorClass = '-mx-1 my-1 h-px bg-border'
