import * as AvatarPrimitive from '@radix-ui/react-avatar'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'
import { avatarColor, contrastText } from '@/lib/colors'
import { fileUrl } from '@/lib/dom'
import { initials } from '@/lib/text'

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg'

const sizeClass: Record<AvatarSize, string> = {
  xs: 'size-5 text-[9px]',
  sm: 'size-6 text-[10px]',
  md: 'size-8 text-xs',
  lg: 'size-10 text-sm',
}

export type AvatarProps = Omit<ComponentProps<typeof AvatarPrimitive.Root>, 'children'> & {
  /** Display name; initials are derived from it. */
  name: string
  /** Hash seed for the fallback colour (use the user's email so it is stable). Defaults to `name`. */
  seed?: string
  /** Image URL. Frappe `/files/...` and `/private/files/...` paths are used as-is (same-origin proxy). */
  src?: string | null
  /** xs 20 · sm 24 · md 32 · lg 40 (px). Default sm. */
  size?: AvatarSize
  square?: boolean
  'data-testid'?: string
}

/** User avatar with hashed-colour initials fallback. */
export function Avatar({ name, seed, src, size = 'sm', square, className, title, ...rest }: AvatarProps) {
  const background = avatarColor(seed ?? name)
  const color = contrastText(background)
  const url = fileUrl(src)
  return (
    <AvatarPrimitive.Root
      className={cn(
        'relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden align-middle font-semibold uppercase leading-none',
        square ? 'rounded-md' : 'rounded-full',
        sizeClass[size],
        className,
      )}
      title={title ?? name}
      {...rest}
    >
      {url && <AvatarPrimitive.Image src={url} alt={name} className="size-full object-cover" />}
      <AvatarPrimitive.Fallback
        className="flex size-full items-center justify-center"
        style={{ backgroundColor: background, color }}
        delayMs={url ? 250 : 0}
      >
        {initials(name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  )
}
