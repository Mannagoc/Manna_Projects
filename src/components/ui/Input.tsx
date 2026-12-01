import { useId } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { inputBaseClass, inputSizeClass } from './inputStyles'
import { Label } from './Label'
import type { UiSize } from './types'

export type InputProps = Omit<ComponentProps<'input'>, 'size'> & {
  /** Default "sm" (28px). */
  size?: UiSize
  leftIcon?: ReactNode
  rightIcon?: ReactNode
  /** Sets aria-invalid + red border. */
  invalid?: boolean
  /** Optional field chrome: label above, hint/error below. */
  label?: ReactNode
  hint?: ReactNode
  error?: ReactNode
  required?: boolean
  /** Class for the outer wrapper when label/hint/error/icons are used. */
  wrapperClassName?: string
  'data-testid'?: string
}

/** Text input with optional icons and field chrome. */
export function Input({
  size = 'sm',
  leftIcon,
  rightIcon,
  invalid,
  label,
  hint,
  error,
  required,
  className,
  wrapperClassName,
  id: idProp,
  'data-testid': testId,
  ...rest
}: InputProps) {
  const autoId = useId()
  const id = idProp ?? autoId
  const isInvalid = invalid || Boolean(error)
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  const iconPad = size === 'xs' ? 'pl-6' : size === 'sm' ? 'pl-7' : 'pl-8'
  const iconPadRight = size === 'xs' ? 'pr-6' : size === 'sm' ? 'pr-7' : 'pr-8'
  const iconBox = cn(
    'pointer-events-none absolute inset-y-0 flex items-center text-text-3',
    size === 'xs' ? 'w-6 [&_svg]:size-3' : size === 'sm' ? 'w-7 [&_svg]:size-3.5' : 'w-8 [&_svg]:size-4',
    'justify-center',
  )

  const control = (
    <div className={cn('relative', !label && !hint && !error && wrapperClassName)}>
      {leftIcon && <span className={cn(iconBox, 'left-0')}>{leftIcon}</span>}
      <input
        id={id}
        className={cn(inputBaseClass, inputSizeClass[size], leftIcon && iconPad, rightIcon && iconPadRight, className)}
        aria-invalid={isInvalid || undefined}
        aria-describedby={describedBy}
        aria-required={required || undefined}
        required={required}
        data-testid={testId}
        {...rest}
      />
      {rightIcon && <span className={cn(iconBox, 'right-0')}>{rightIcon}</span>}
    </div>
  )

  if (!label && !hint && !error) return control

  return (
    <div className={cn('flex flex-col gap-1', wrapperClassName)}>
      {label && (
        <Label htmlFor={id} required={required}>
          {label}
        </Label>
      )}
      {control}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-danger-fg" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-text-3">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
