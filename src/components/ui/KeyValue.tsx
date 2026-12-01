import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type KeyValueItem = {
  key?: string
  label: ReactNode
  value: ReactNode
  icon?: ReactNode
}

export type KeyValueRowProps = Omit<ComponentProps<'div'>, 'children'> & {
  label: ReactNode
  value: ReactNode
  icon?: ReactNode
  /** Width of the label column (px or CSS length). Default 120. */
  labelWidth?: number | string
  size?: 'sm' | 'md'
}

/** One label/value pair. Use inside <KeyValue> (a <dl>). */
export function KeyValueRow({ label, value, icon, labelWidth = 120, size = 'sm', className, ...rest }: KeyValueRowProps) {
  return (
    <div className={cn('flex min-w-0 items-start gap-3', className)} {...rest}>
      <dt
        className={cn('flex shrink-0 items-center gap-1.5 text-text-3 [&_svg]:size-3.5', size === 'sm' ? 'text-sm leading-5' : 'text-base leading-6')}
        style={{ width: labelWidth }}
      >
        {icon}
        <span className="truncate">{label}</span>
      </dt>
      <dd className={cn('min-w-0 flex-1 text-text', size === 'sm' ? 'text-sm leading-5' : 'text-base leading-6')}>{value}</dd>
    </div>
  )
}

export type KeyValueProps = Omit<ComponentProps<'dl'>, 'children'> & {
  items: KeyValueItem[]
  columns?: 1 | 2
  labelWidth?: number | string
  size?: 'sm' | 'md'
  'data-testid'?: string
}

/** Definition list of label/value pairs (task quick fields, report headers). */
export function KeyValue({ items, columns = 1, labelWidth, size, className, ...rest }: KeyValueProps) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-2', columns === 2 ? 'grid-cols-2' : 'grid-cols-1', className)} {...rest}>
      {items.map((item, i) => (
        <KeyValueRow key={item.key ?? i} label={item.label} value={item.value} icon={item.icon} labelWidth={labelWidth} size={size} />
      ))}
    </dl>
  )
}
