import * as SwitchPrimitive from '@radix-ui/react-switch'
import { useId } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type SwitchProps = ComponentProps<typeof SwitchPrimitive.Root> & {
  label?: ReactNode
  description?: ReactNode
  size?: 'sm' | 'md'
  /** Put the label before the switch. */
  labelPosition?: 'left' | 'right'
  'data-testid'?: string
}

/** Toggle switch (Radix) with optional label/description. */
export function Switch({ label, description, size = 'sm', labelPosition = 'right', className, id: idProp, disabled, 'data-testid': testId, ...rest }: SwitchProps) {
  const autoId = useId()
  const id = idProp ?? autoId

  const control = (
    <SwitchPrimitive.Root
      id={id}
      disabled={disabled}
      className={cn(
        'peer inline-flex shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-border-strong',
        'transition-colors duration-150 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
        'data-[state=checked]:bg-brand disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-4 w-7' : 'h-5 w-9',
        !label && className,
      )}
      data-testid={testId}
      {...rest}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'block rounded-full bg-white shadow-sm transition-transform duration-150',
          size === 'sm' ? 'size-3 data-[state=checked]:translate-x-3' : 'size-4 data-[state=checked]:translate-x-4',
        )}
      />
    </SwitchPrimitive.Root>
  )

  if (!label) return control

  const text = (
    <div className="flex min-w-0 flex-col">
      <label htmlFor={id} className={cn('cursor-pointer select-none text-sm leading-4 text-text', disabled && 'cursor-not-allowed opacity-60')}>
        {label}
      </label>
      {description && <span className="mt-0.5 text-xs text-text-3">{description}</span>}
    </div>
  )

  return (
    <div className={cn('flex items-start gap-2', labelPosition === 'left' && 'justify-between', className)}>
      {labelPosition === 'left' && text}
      {control}
      {labelPosition === 'right' && text}
    </div>
  )
}
