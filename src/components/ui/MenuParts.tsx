import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { formatHotkey } from '@/lib/keyboard'
import { menuShortcutClass } from './menu'

export type MenuShortcutProps = {
  /** Hotkey string ("mod+k") rendered as plain text, e.g. "⌘K" / "Ctrl K". */
  keys?: string
  children?: ReactNode
  className?: string
}

/** Right-aligned shortcut hint inside a menu item. */
export function MenuShortcut({ keys, children, className }: MenuShortcutProps) {
  const text = keys ? formatHotkey(keys).map((step) => step.join('')).join(' ') : null
  if (!text && !children) return null
  return (
    <span className={cn(menuShortcutClass, className)} aria-hidden="true">
      {children ?? text}
    </span>
  )
}

export type MenuItemBodyProps = {
  icon?: ReactNode
  children?: ReactNode
  shortcut?: string
  /** Secondary text at the right (count, state). */
  hint?: ReactNode
}

/** Icon + label + hint/shortcut layout shared by dropdown and context menu items. */
export function MenuItemBody({ icon, children, shortcut, hint }: MenuItemBodyProps) {
  return (
    <>
      {icon && <span className="inline-flex shrink-0 items-center">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="ml-auto pl-3 text-xs text-text-3">{hint}</span>}
      {shortcut && <MenuShortcut keys={shortcut} className={hint ? 'ml-2 pl-0' : undefined} />}
    </>
  )
}
