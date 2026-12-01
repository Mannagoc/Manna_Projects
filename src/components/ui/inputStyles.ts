import type { UiSize } from './types'

/** Shared classes for text-like controls (Input, Textarea, SearchInput, Select trigger). */

export const inputBaseClass =
  'w-full min-w-0 rounded-control border border-border bg-bg text-text placeholder:text-text-3 ' +
  'transition-colors duration-100 outline-none ' +
  'hover:border-border-strong focus:border-brand focus:ring-2 focus:ring-brand/20 ' +
  'disabled:cursor-not-allowed disabled:bg-bg-subtle disabled:opacity-60 ' +
  'aria-invalid:border-danger aria-invalid:focus:ring-danger/20'

export const inputSizeClass: Record<UiSize, string> = {
  xs: 'h-6 px-2 text-xs',
  sm: 'h-7 px-2.5 text-sm',
  md: 'h-8 px-3 text-base',
}
