import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { buttonClass, type ButtonSize, type ButtonVariant } from './buttonStyles'
import { Spinner } from './Spinner'

export type ButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  /** Default "secondary". */
  variant?: ButtonVariant
  /** Default "sm" (28px). xs = 24px, md = 32px. */
  size?: ButtonSize
  /** Shows a spinner and disables the button. */
  loading?: boolean
  leftIcon?: ReactNode
  rightIcon?: ReactNode
  fullWidth?: boolean
  /** Pressed/selected look (also sets data-active). */
  active?: boolean
  children?: ReactNode
  'data-testid'?: string
}

/** Standard button. Icons are sized automatically (lucide icons work out of the box). */
export function Button({
  variant = 'secondary',
  size = 'sm',
  loading = false,
  leftIcon,
  rightIcon,
  fullWidth,
  active,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonClass({ variant, size, fullWidth }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-pressed={active === undefined ? undefined : active}
      data-active={active ? '' : undefined}
      data-loading={loading ? '' : undefined}
      {...rest}
    >
      {loading ? (
        <Spinner size={size === 'xs' ? 'xs' : 'sm'} />
      ) : leftIcon ? (
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {leftIcon}
        </span>
      ) : null}
      {children !== undefined && children !== null && <span className="truncate">{children}</span>}
      {rightIcon && !loading && (
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {rightIcon}
        </span>
      )}
    </button>
  )
}
