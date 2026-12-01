import { useCallback, useEffect, useRef, useState } from 'react'
import type { ComponentProps, KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { readStorage, writeStorage } from '@/lib/useLocalStorage'

export type ResizableProps = Omit<ComponentProps<'div'>, 'children'> & {
  children: ReactNode
  /** Which side of the main content this panel sits on. The drag handle is on the inner edge. Default "right". */
  side?: 'left' | 'right'
  /** Controlled width (px). */
  size?: number
  /** Default 320. */
  defaultSize?: number
  /** Default 200. */
  minSize?: number
  /** Default 800. */
  maxSize?: number
  onSizeChange?: (size: number) => void
  /** Persist the width in localStorage under this key. */
  storageKey?: string
  /** Hide the panel (width 0, handle hidden). */
  collapsed?: boolean
  handleClassName?: string
  /** Accessible name for the handle. Default "Resize panel". */
  handleLabel?: string
  'data-testid'?: string
}

const KEY_STEP = 16

/**
 * Resizable side panel: `<div class="flex"><main/><Resizable side="right">…</Resizable></div>`.
 * Drag the handle with the pointer, or focus it and use ←/→ (Home/End = min/max, double-click = reset).
 */
export function Resizable({
  children,
  side = 'right',
  size: sizeProp,
  defaultSize = 320,
  minSize = 200,
  maxSize = 800,
  onSizeChange,
  storageKey,
  collapsed,
  className,
  handleClassName,
  handleLabel = 'Resize panel',
  style,
  ...rest
}: ResizableProps) {
  const clamp = useCallback((n: number) => Math.min(maxSize, Math.max(minSize, Math.round(n))), [minSize, maxSize])
  const [sizeState, setSizeState] = useState(() => clamp(storageKey ? readStorage(storageKey, defaultSize) : defaultSize))
  const size = clamp(sizeProp ?? sizeState)
  const [dragging, setDragging] = useState(false)
  const dragStart = useRef<{ x: number; size: number } | null>(null)

  const update = useCallback(
    (next: number) => {
      const clamped = clamp(next)
      if (sizeProp === undefined) setSizeState(clamped)
      if (storageKey) writeStorage(storageKey, clamped)
      onSizeChange?.(clamped)
    },
    [clamp, sizeProp, storageKey, onSizeChange],
  )

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStart.current = { x: e.clientX, size }
    setDragging(true)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const start = dragStart.current
    if (!start) return
    const delta = e.clientX - start.x
    // Panel on the right grows when the handle moves left.
    update(side === 'right' ? start.size - delta : start.size + delta)
  }

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return
    dragStart.current = null
    setDragging(false)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  useEffect(() => {
    if (!dragging) return undefined
    const previousCursor = document.body.style.cursor
    const previousSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    return () => {
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousSelect
    }
  }, [dragging])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const grow = side === 'right' ? 'ArrowLeft' : 'ArrowRight'
    const shrink = side === 'right' ? 'ArrowRight' : 'ArrowLeft'
    if (e.key === grow) update(size + KEY_STEP)
    else if (e.key === shrink) update(size - KEY_STEP)
    else if (e.key === 'Home') update(minSize)
    else if (e.key === 'End') update(maxSize)
    else return
    e.preventDefault()
  }

  const handle = (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={handleLabel}
      aria-valuemin={minSize}
      aria-valuemax={maxSize}
      aria-valuenow={size}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => update(defaultSize)}
      onKeyDown={onKeyDown}
      className={cn(
        'group relative z-10 w-1 shrink-0 cursor-col-resize touch-none select-none outline-none',
        'before:absolute before:inset-y-0 before:-left-1 before:-right-1 before:content-[""]',
        'after:absolute after:inset-y-0 after:left-0 after:w-px after:bg-border after:transition-colors after:content-[""]',
        'hover:after:w-0.5 hover:after:bg-brand focus-visible:after:w-0.5 focus-visible:after:bg-brand',
        dragging && 'after:w-0.5 after:bg-brand',
        handleClassName,
      )}
      data-dragging={dragging ? '' : undefined}
    />
  )

  if (collapsed) return null

  return (
    <div
      className={cn('flex h-full min-h-0 shrink-0', className)}
      style={{ width: size, ...style }}
      data-side={side}
      {...rest}
    >
      {side === 'right' && handle}
      <div className="min-w-0 flex-1 overflow-hidden">{children}</div>
      {side === 'left' && handle}
    </div>
  )
}
