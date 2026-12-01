import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area'
import type { ComponentProps, Ref } from 'react'
import { cn } from '@/lib/cn'

export type ScrollAreaProps = ComponentProps<typeof ScrollAreaPrimitive.Root> & {
  orientation?: 'vertical' | 'horizontal' | 'both'
  viewportClassName?: string
  /** Ref to the scrolling viewport (for virtualizers / scroll restoration). */
  viewportRef?: Ref<HTMLDivElement>
  'data-testid'?: string
}

export function ScrollBar({ className, orientation = 'vertical', ...props }: ComponentProps<typeof ScrollAreaPrimitive.Scrollbar>) {
  return (
    <ScrollAreaPrimitive.Scrollbar
      orientation={orientation}
      className={cn(
        'z-10 flex touch-none select-none p-px transition-colors',
        orientation === 'vertical' && 'h-full w-2',
        orientation === 'horizontal' && 'h-2 flex-col',
        className,
      )}
      {...props}
    >
      <ScrollAreaPrimitive.Thumb className="relative flex-1 rounded-full bg-border-strong hover:bg-text-3" />
    </ScrollAreaPrimitive.Scrollbar>
  )
}

/** Custom-scrollbar container (Radix). The viewport fills the root; give the root a height. */
export function ScrollArea({ className, children, orientation = 'vertical', viewportClassName, viewportRef, type = 'hover', scrollHideDelay = 400, ...props }: ScrollAreaProps) {
  return (
    <ScrollAreaPrimitive.Root type={type} scrollHideDelay={scrollHideDelay} className={cn('relative overflow-hidden', className)} {...props}>
      <ScrollAreaPrimitive.Viewport ref={viewportRef} className={cn('size-full rounded-[inherit] [&>div]:block!', viewportClassName)}>
        {children}
      </ScrollAreaPrimitive.Viewport>
      {(orientation === 'vertical' || orientation === 'both') && <ScrollBar orientation="vertical" />}
      {(orientation === 'horizontal' || orientation === 'both') && <ScrollBar orientation="horizontal" />}
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}
