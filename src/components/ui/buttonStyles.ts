import { cn } from '@/lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
export type ButtonSize = 'xs' | 'sm' | 'md'

export const buttonBaseClass =
  'inline-flex items-center justify-center whitespace-nowrap rounded-control font-medium select-none ' +
  'transition-colors duration-100 outline-none cursor-pointer ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ' +
  'disabled:pointer-events-none disabled:opacity-50'

export const buttonSizeClass: Record<ButtonSize, string> = {
  xs: 'h-6 px-2 text-xs gap-1 [&_svg]:size-3.5',
  sm: 'h-7 px-2.5 text-sm gap-1.5 [&_svg]:size-4',
  md: 'h-8 px-3 text-base gap-1.5 [&_svg]:size-4',
}

export const iconButtonSizeClass: Record<ButtonSize, string> = {
  xs: 'size-6 [&_svg]:size-3.5',
  sm: 'size-7 [&_svg]:size-4',
  md: 'size-8 [&_svg]:size-4',
}

export const buttonVariantClass: Record<ButtonVariant, string> = {
  primary:
    'bg-brand text-brand-fg shadow-xs hover:bg-brand-hover active:bg-brand-hover ' +
    'data-active:bg-brand-hover',
  secondary:
    'bg-bg-subtle text-text border border-border hover:bg-bg-hover hover:border-border-strong ' +
    'active:bg-bg-active data-active:bg-bg-hover data-active:border-border-strong',
  outline:
    'bg-bg text-text border border-border-strong hover:bg-bg-hover active:bg-bg-active ' +
    'data-active:bg-bg-hover',
  ghost:
    'bg-transparent text-text-2 hover:bg-bg-hover hover:text-text active:bg-bg-active ' +
    'data-active:bg-bg-hover data-active:text-text',
  danger: 'bg-danger text-white shadow-xs hover:bg-danger-hover active:bg-danger-hover',
}

export type ButtonClassOptions = {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
  icon?: boolean
}

/** Class list for a button-looking element (also used for `<Link>`s). */
export function buttonClass({ variant = 'secondary', size = 'sm', fullWidth, icon }: ButtonClassOptions = {}): string {
  return cn(
    buttonBaseClass,
    icon ? iconButtonSizeClass[size] : buttonSizeClass[size],
    buttonVariantClass[variant],
    fullWidth && 'w-full',
  )
}
