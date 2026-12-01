import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { useContext } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Shortcut } from './Shortcut'
import { TooltipProviderContext } from './tooltipContext'

export type TooltipProviderProps = {
  children: ReactNode
  /** Hover delay before the first tooltip opens (ms). Default 300. */
  delayDuration?: number
  /** Window during which moving to another trigger opens instantly (ms). Default 250. */
  skipDelayDuration?: number
}

/** Mount once near the app root so tooltips share their open-delay state. */
export function TooltipProvider({ children, delayDuration = 300, skipDelayDuration = 250 }: TooltipProviderProps) {
  return (
    <TooltipPrimitive.Provider delayDuration={delayDuration} skipDelayDuration={skipDelayDuration}>
      <TooltipProviderContext value={true}>{children}</TooltipProviderContext>
    </TooltipPrimitive.Provider>
  )
}

export type TooltipProps = {
  /** Tooltip body. Falsy → children render without a tooltip. */
  content: ReactNode
  /** A single element that accepts a ref (Button, IconButton, span …). */
  children: ReactElement
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
  delayDuration?: number
  /** Hotkey hint rendered after the content, e.g. "mod+k". */
  shortcut?: string
  disabled?: boolean
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
  'data-testid'?: string
}

const tooltipContentClass =
  'z-[60] max-w-xs rounded-md bg-tooltip px-2 py-1 text-xs leading-4 text-tooltip-fg shadow-md select-none ' +
  'animate-fade-in data-[state=closed]:animate-fade-out'

/** Accessible tooltip (Radix). Works without a provider by creating a local one. */
export function Tooltip({
  content,
  children,
  side = 'top',
  align = 'center',
  sideOffset = 6,
  delayDuration,
  shortcut,
  disabled,
  open,
  defaultOpen,
  onOpenChange,
  className,
  'data-testid': testId,
}: TooltipProps) {
  const hasProvider = useContext(TooltipProviderContext)
  if (disabled || content === null || content === undefined || content === false || content === '') {
    return children
  }
  const tooltip = (
    <TooltipPrimitive.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange} delayDuration={delayDuration}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          align={align}
          sideOffset={sideOffset}
          collisionPadding={8}
          className={cn(tooltipContentClass, 'inline-flex items-center gap-1.5', className)}
          data-testid={testId}
        >
          <span>{content}</span>
          {shortcut && <Shortcut keys={shortcut} variant="tooltip" />}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
  return hasProvider ? tooltip : <TooltipPrimitive.Provider delayDuration={delayDuration ?? 300}>{tooltip}</TooltipPrimitive.Provider>
}
