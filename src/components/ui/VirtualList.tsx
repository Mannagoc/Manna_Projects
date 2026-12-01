import { useVirtualizer } from '@tanstack/react-virtual'
import { useCallback, useEffect, useImperativeHandle, useRef } from 'react'
import type { CSSProperties, ReactNode, Ref } from 'react'
import { cn } from '@/lib/cn'

export type VirtualListHandle = {
  scrollToIndex: (index: number, options?: { align?: 'start' | 'center' | 'end' | 'auto'; behavior?: 'auto' | 'smooth' }) => void
  scrollToOffset: (offset: number, options?: { behavior?: 'auto' | 'smooth' }) => void
  getScrollElement: () => HTMLDivElement | null
}

export type VirtualListProps<T> = {
  items: readonly T[]
  renderRow: (item: T, index: number) => ReactNode
  /** Stable key per row (defaults to the index). */
  getKey?: (item: T, index: number) => string | number
  /** Estimated row height in px (or per index). Default 36. */
  estimateSize?: number | ((index: number) => number)
  /** Rows rendered beyond the viewport. Default 8. */
  overscan?: number
  /** Measure real row heights (dynamic content). Default true. */
  dynamic?: boolean
  gap?: number
  paddingStart?: number
  paddingEnd?: number
  /** Called once per `items.length` when the last `endReachedThreshold` rows become visible. */
  onEndReached?: () => void
  endReachedThreshold?: number
  /** Class for the scroll container (needs a height; defaults to `h-full`). */
  className?: string
  style?: CSSProperties
  rowClassName?: string | ((item: T, index: number) => string | undefined)
  /** Rendered instead of rows when `items` is empty. */
  emptyState?: ReactNode
  role?: string
  rowRole?: string
  ref?: Ref<VirtualListHandle>
  scrollRef?: Ref<HTMLDivElement>
  'data-testid'?: string
}

function setRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (!ref) return
  if (typeof ref === 'function') ref(value)
  else ref.current = value
}

/** Virtualised vertical list (@tanstack/react-virtual). Use for > ~150 rows. */
export function VirtualList<T>({
  items,
  renderRow,
  getKey,
  estimateSize = 36,
  overscan = 8,
  dynamic = true,
  gap,
  paddingStart,
  paddingEnd,
  onEndReached,
  endReachedThreshold = 10,
  className,
  style,
  rowClassName,
  emptyState,
  role = 'list',
  rowRole = 'listitem',
  ref,
  scrollRef,
  'data-testid': testId,
}: VirtualListProps<T>) {
  const scrollElementRef = useRef<HTMLDivElement | null>(null)
  const estimate = useCallback(
    (index: number) => (typeof estimateSize === 'function' ? estimateSize(index) : estimateSize),
    [estimateSize],
  )

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollElementRef.current,
    estimateSize: estimate,
    overscan,
    gap,
    paddingStart,
    paddingEnd,
    getItemKey: getKey ? (index) => getKey(items[index], index) : undefined,
  })

  useImperativeHandle(
    ref,
    () => ({
      scrollToIndex: (index, options) => virtualizer.scrollToIndex(index, options),
      scrollToOffset: (offset, options) => virtualizer.scrollToOffset(offset, options),
      getScrollElement: () => scrollElementRef.current,
    }),
    [virtualizer],
  )

  const virtualItems = virtualizer.getVirtualItems()
  const lastVisible = virtualItems.length > 0 ? virtualItems[virtualItems.length - 1].index : -1
  const firedForLength = useRef(-1)
  useEffect(() => {
    if (!onEndReached || items.length === 0) return
    if (lastVisible >= items.length - 1 - endReachedThreshold && firedForLength.current !== items.length) {
      firedForLength.current = items.length
      onEndReached()
    }
  }, [lastVisible, items.length, endReachedThreshold, onEndReached])

  const assignScrollRef = useCallback(
    (el: HTMLDivElement | null) => {
      scrollElementRef.current = el
      setRef(scrollRef, el)
    },
    [scrollRef],
  )

  return (
    <div ref={assignScrollRef} role={role} className={cn('relative h-full overflow-auto', className)} style={style} data-testid={testId}>
      {items.length === 0 ? (
        emptyState
      ) : (
        <div style={{ height: virtualizer.getTotalSize(), width: '100%', position: 'relative' }}>
          {virtualItems.map((virtualRow) => {
            const item = items[virtualRow.index]
            const rowClass = typeof rowClassName === 'function' ? rowClassName(item, virtualRow.index) : rowClassName
            return (
              <div
                key={virtualRow.key}
                data-index={virtualRow.index}
                ref={dynamic ? virtualizer.measureElement : undefined}
                role={rowRole}
                className={rowClass}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${virtualRow.start}px)`,
                  ...(dynamic ? {} : { height: virtualRow.size }),
                }}
              >
                {renderRow(item, virtualRow.index)}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
