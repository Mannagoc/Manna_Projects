import { X } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { tint } from '@/lib/colors'

export type ChipProps = Omit<ComponentProps<'span'>, 'color'> & {
  label?: ReactNode
  children?: ReactNode
  /** Shows a remove (×) button. */
  onRemove?: () => void
  /** Any CSS colour (token var or hex from `tagColor()`): tinted background + coloured text. */
  color?: string
  icon?: ReactNode
  size?: 'xs' | 'sm'
  disabled?: boolean
  /** aria-label for the remove button. Default "Remove <label>". */
  removeLabel?: string
  'data-testid'?: string
}

/** Removable chip (tags, filters, selected assignees). */
export function Chip({ label, children, onRemove, color, icon, size = 'sm', disabled, removeLabel, className, style, onClick, ...rest }: ChipProps) {
  const content = label ?? children
  const text = typeof content === 'string' ? content : 'item'
  const dynamicStyle = color ? { backgroundColor: tint(color, 14), color, ...style } : style
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full font-medium leading-none',
        size === 'xs' ? 'h-5 px-1.5 text-2xs' : 'h-6 px-2 text-xs',
        !color && 'bg-bg-hover text-text-2',
        onClick && !disabled && 'cursor-pointer hover:brightness-95',
        disabled && 'opacity-50',
        className,
      )}
      style={dynamicStyle}
      onClick={disabled ? undefined : onClick}
      aria-disabled={disabled || undefined}
      {...rest}
    >
      {icon && <span className="inline-flex shrink-0 [&_svg]:size-3">{icon}</span>}
      <span className="truncate">{content}</span>
      {onRemove && (
        <button
          type="button"
          aria-label={removeLabel ?? `Remove ${text}`}
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' || e.key === 'Delete') {
              e.preventDefault()
              onRemove()
            }
          }}
          className={cn(
            '-mr-1 inline-flex shrink-0 items-center justify-center rounded-full opacity-70 transition-opacity',
            'hover:bg-black/10 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-current',
            size === 'xs' ? 'size-3.5 [&_svg]:size-2.5' : 'size-4 [&_svg]:size-3',
          )}
        >
          <X />
        </button>
      )}
    </span>
  )
}
