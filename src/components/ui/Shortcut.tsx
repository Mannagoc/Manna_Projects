import { Fragment } from 'react'
import { cn } from '@/lib/cn'
import { formatHotkey } from '@/lib/keyboard'
import { Kbd } from './Kbd'

export type ShortcutProps = {
  /** Hotkey string, e.g. "mod+k", "g h", "?" */
  keys: string
  variant?: 'default' | 'tooltip'
  className?: string
  'data-testid'?: string
}

/** Renders a hotkey as key caps: ⌘ K · G then H. */
export function Shortcut({ keys, variant = 'default', className, ...rest }: ShortcutProps) {
  const steps = formatHotkey(keys)
  if (steps.length === 0) return null
  return (
    <span
      className={cn('inline-flex items-center gap-1 whitespace-nowrap', className)}
      aria-label={`Shortcut: ${keys}`}
      {...rest}
    >
      {steps.map((labels, stepIndex) => (
        <Fragment key={stepIndex}>
          {stepIndex > 0 && (
            <span className={cn('text-2xs', variant === 'tooltip' ? 'text-tooltip-fg/70' : 'text-text-3')}>then</span>
          )}
          {labels.map((label, i) => (
            <Kbd key={`${stepIndex}-${i}`} variant={variant}>
              {label}
            </Kbd>
          ))}
        </Fragment>
      ))}
    </span>
  )
}
