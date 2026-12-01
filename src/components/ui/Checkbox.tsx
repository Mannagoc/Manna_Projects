import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import { Check, Minus } from 'lucide-react'
import { useId } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type CheckboxProps = Omit<ComponentProps<typeof CheckboxPrimitive.Root>, 'checked' | 'onCheckedChange' | 'defaultChecked'> & {
  checked?: boolean | 'indeterminate'
  defaultChecked?: boolean
  /** Receives a plain boolean (indeterminate → true on click). */
  onCheckedChange?: (checked: boolean) => void
  /** Convenience for `checked="indeterminate"`. */
  indeterminate?: boolean
  label?: ReactNode
  description?: ReactNode
  size?: 'sm' | 'md'
  'data-testid'?: string
}

/** Accessible checkbox (Radix) with optional label/description and indeterminate state. */
export function Checkbox({
  checked,
  defaultChecked,
  onCheckedChange,
  indeterminate,
  label,
  description,
  size = 'sm',
  className,
  id: idProp,
  disabled,
  'data-testid': testId,
  ...rest
}: CheckboxProps) {
  const autoId = useId()
  const id = idProp ?? autoId
  const resolvedChecked = indeterminate ? 'indeterminate' : checked

  const box = (
    <CheckboxPrimitive.Root
      id={id}
      checked={resolvedChecked}
      defaultChecked={defaultChecked}
      onCheckedChange={(state) => onCheckedChange?.(state === true)}
      disabled={disabled}
      className={cn(
        'peer inline-flex shrink-0 items-center justify-center rounded-sm border border-border-strong bg-bg text-brand-fg',
        'transition-colors duration-100 outline-none hover:border-brand',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
        'data-[state=checked]:border-brand data-[state=checked]:bg-brand',
        'data-[state=indeterminate]:border-brand data-[state=indeterminate]:bg-brand',
        'disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'size-4' : 'size-5',
        !label && className,
      )}
      data-testid={testId}
      {...rest}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
        {resolvedChecked === 'indeterminate' ? (
          <Minus className={size === 'sm' ? 'size-3' : 'size-3.5'} strokeWidth={3} />
        ) : (
          <Check className={size === 'sm' ? 'size-3' : 'size-3.5'} strokeWidth={3} />
        )}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )

  if (!label) return box

  return (
    <div className={cn('flex items-start gap-2', className)}>
      {box}
      <div className="flex min-w-0 flex-col">
        <label htmlFor={id} className={cn('cursor-pointer select-none text-sm leading-4 text-text', disabled && 'cursor-not-allowed opacity-60', size === 'md' && 'leading-5')}>
          {label}
        </label>
        {description && <span className="mt-0.5 text-xs text-text-3">{description}</span>}
      </div>
    </div>
  )
}
