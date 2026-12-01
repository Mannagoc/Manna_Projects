/** Shared class lists for Radix menu-like surfaces (DropdownMenu, ContextMenu, Select). */

export const menuContentClass =
  'z-50 min-w-[180px] max-h-(--radix-dropdown-menu-content-available-height) overflow-hidden ' +
  'rounded-lg border border-border bg-bg-elevated p-1 text-text shadow-popover outline-none ' +
  'origin-(--radix-dropdown-menu-content-transform-origin) ' +
  'data-[state=open]:animate-scale-in data-[state=closed]:animate-fade-out'

export const contextMenuContentClass =
  'z-50 min-w-[180px] overflow-hidden rounded-lg border border-border bg-bg-elevated p-1 text-text ' +
  'shadow-popover outline-none origin-(--radix-context-menu-content-transform-origin) ' +
  'data-[state=open]:animate-scale-in data-[state=closed]:animate-fade-out'

export const menuItemClass =
  'relative flex h-7 w-full cursor-default select-none items-center gap-2 rounded-md px-2 text-sm ' +
  'text-text outline-none transition-colors duration-75 ' +
  'data-highlighted:bg-bg-hover data-highlighted:text-text ' +
  'data-disabled:pointer-events-none data-disabled:opacity-50 ' +
  '[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-text-2'

export const menuItemDestructiveClass =
  'text-danger-fg data-highlighted:bg-danger/10 data-highlighted:text-danger-fg [&_svg]:text-danger-fg'

export const menuCheckItemClass = `${menuItemClass} pl-7`

export const menuIndicatorClass = 'absolute left-2 inline-flex size-3.5 items-center justify-center'

export const menuLabelClass = 'px-2 py-1.5 text-xs font-medium text-text-3'

export const menuSeparatorClass = '-mx-1 my-1 h-px bg-border'

export const menuShortcutClass = 'ml-auto pl-4 text-xs tracking-wide text-text-3'

export const menuSubTriggerClass = `${menuItemClass} data-[state=open]:bg-bg-hover`
