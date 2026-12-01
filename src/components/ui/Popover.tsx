import * as PopoverPrimitive from '@radix-ui/react-popover'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

/** Styled Radix Popover. Compose Popover / PopoverTrigger / PopoverContent. */

export const Popover = PopoverPrimitive.Root
export const PopoverTrigger = PopoverPrimitive.Trigger
export const PopoverAnchor = PopoverPrimitive.Anchor
export const PopoverClose = PopoverPrimitive.Close

export type PopoverContentProps = ComponentProps<typeof PopoverPrimitive.Content> & {
  /** Show a small arrow pointing at the trigger. */
  arrow?: boolean
  /** Remove the default padding (for pickers with their own list layout). */
  unpadded?: boolean
  'data-testid'?: string
}

export function PopoverContent({
  className,
  align = 'start',
  sideOffset = 6,
  collisionPadding = 8,
  arrow,
  unpadded,
  children,
  ...props
}: PopoverContentProps) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          'z-50 max-h-(--radix-popover-content-available-height) overflow-auto rounded-lg border border-border bg-bg-elevated text-text shadow-popover outline-none',
          'origin-(--radix-popover-content-transform-origin) data-[state=open]:animate-scale-in data-[state=closed]:animate-fade-out',
          unpadded ? 'p-0' : 'p-3',
          className,
        )}
        {...props}
      >
        {children}
        {arrow && <PopoverPrimitive.Arrow className="fill-bg-elevated drop-shadow-[0_1px_0_var(--color-border)]" width={12} height={6} />}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  )
}
