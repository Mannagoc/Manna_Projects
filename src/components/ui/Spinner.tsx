import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg'

const sizePx: Record<SpinnerSize, number> = { xs: 12, sm: 16, md: 20, lg: 28 }

export type SpinnerProps = Omit<ComponentProps<'svg'>, 'children'> & {
  size?: SpinnerSize
  /** Screen-reader text. Default "Loading". */
  label?: string
  'data-testid'?: string
}

/** Circular loading indicator (inherits `currentColor`). */
export function Spinner({ size = 'sm', label = 'Loading', className, ...rest }: SpinnerProps) {
  const px = sizePx[size]
  return (
    <svg
      role="status"
      aria-label={label}
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      className={cn('shrink-0 animate-spin text-current', className)}
      {...rest}
    >
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="2.5" className="opacity-20" />
      <path
        d="M21.5 12a9.5 9.5 0 0 0-9.5-9.5"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  )
}
