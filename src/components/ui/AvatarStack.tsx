import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'
import { Avatar, type AvatarSize } from './Avatar'
import { Tooltip } from './Tooltip'

export type AvatarStackUser = {
  name: string
  seed?: string
  src?: string | null
}

const overlapClass: Record<AvatarSize, string> = {
  xs: '-ml-1.5',
  sm: '-ml-2',
  md: '-ml-2.5',
  lg: '-ml-3',
}

const bubbleText: Record<AvatarSize, string> = {
  xs: 'size-5 text-[9px]',
  sm: 'size-6 text-[10px]',
  md: 'size-8 text-xs',
  lg: 'size-10 text-sm',
}

export type AvatarStackProps = Omit<ComponentProps<'div'>, 'children'> & {
  users: AvatarStackUser[]
  /** Avatars shown before the "+N" bubble. Default 3. */
  max?: number
  size?: AvatarSize
  /** Show each avatar's name in a tooltip. Default true. */
  tooltips?: boolean
  'data-testid'?: string
}

/** Overlapping avatars with a "+N" overflow bubble. */
export function AvatarStack({ users, max = 3, size = 'sm', tooltips = true, className, ...rest }: AvatarStackProps) {
  const visible = users.length > max ? users.slice(0, max) : users
  const rest_ = users.length > max ? users.slice(max) : []
  return (
    <div className={cn('inline-flex items-center', className)} {...rest}>
      {visible.map((user, i) => {
        const avatar = (
          <Avatar
            name={user.name}
            seed={user.seed}
            src={user.src}
            size={size}
            className={cn('ring-2 ring-bg', i > 0 && overlapClass[size])}
          />
        )
        return tooltips ? (
          <Tooltip key={`${user.seed ?? user.name}-${i}`} content={user.name}>
            <span className="inline-flex">{avatar}</span>
          </Tooltip>
        ) : (
          <span key={`${user.seed ?? user.name}-${i}`} className="inline-flex">
            {avatar}
          </span>
        )
      })}
      {rest_.length > 0 && (
        <Tooltip
          content={
            <span className="block">
              {rest_.map((u) => (
                <span key={u.seed ?? u.name} className="block">
                  {u.name}
                </span>
              ))}
            </span>
          }
        >
          <span
            className={cn(
              'inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-bg-subtle font-medium text-text-2 ring-2 ring-bg',
              bubbleText[size],
              visible.length > 0 && overlapClass[size],
            )}
            aria-label={`${rest_.length} more: ${rest_.map((u) => u.name).join(', ')}`}
          >
            +{rest_.length}
          </span>
        </Tooltip>
      )}
    </div>
  )
}
