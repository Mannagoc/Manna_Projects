import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { buttonClass, type ButtonSize, type ButtonVariant } from './buttonStyles'
import { Spinner } from './Spinner'
import { Tooltip } from './Tooltip'

export type IconButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  /** Required: used as aria-label and as the tooltip text. */
  label: string
  /** The icon (lucide element). `children` is accepted as an alias. */
  icon?: ReactNode
  children?: ReactNode
  /** Default "ghost". */
  variant?: ButtonVariant
  /** Default "sm" (28px). */
  size?: ButtonSize
  loading?: boolean
  active?: boolean
  /** `false` disables the tooltip; a node replaces the label text. Default true. */
  tooltip?: boolean | ReactNode
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left'
  /** Hotkey hint shown in the tooltip, e.g. "mod+k". */
  shortcut?: string
  /** Round instead of rounded-corner. */
  round?: boolean
  'data-testid'?: string
}

/** Square icon-only button with mandatory accessible label and tooltip. */
export function IconButton({
  label,
  icon,
  children,
  variant = 'ghost',
  size = 'sm',
  loading = false,
  active,
  tooltip = true,
  tooltipSide,
  shortcut,
  round,
  className,
  disabled,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const button = (
    <button
      type={type}
      aria-label={label}
      className={cn(buttonClass({ variant, size, icon: true }), 'shrink-0', round && 'rounded-full', className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-pressed={active === undefined ? undefined : active}
      data-active={active ? '' : undefined}
      {...rest}
    >
      {loading ? <Spinner size={size === 'xs' ? 'xs' : 'sm'} /> : (icon ?? children)}
    </button>
  )
  if (tooltip === false) return button
  return (
    <Tooltip content={tooltip === true ? label : tooltip} side={tooltipSide} shortcut={shortcut}>
      {button}
    </Tooltip>
  )
}
