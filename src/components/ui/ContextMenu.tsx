import * as ContextMenuPrimitive from '@radix-ui/react-context-menu'
import { Check, ChevronRight, Circle } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import {
  contextMenuContentClass,
  menuCheckItemClass,
  menuIndicatorClass,
  menuItemClass,
  menuItemDestructiveClass,
  menuLabelClass,
  menuSeparatorClass,
  menuSubTriggerClass,
} from './menu'
import { MenuItemBody, MenuShortcut } from './MenuParts'

/** Styled Radix ContextMenu (right-click). Same item API as DropdownMenu. */

export const ContextMenu = ContextMenuPrimitive.Root
export const ContextMenuTrigger = ContextMenuPrimitive.Trigger
export const ContextMenuGroup = ContextMenuPrimitive.Group
export const ContextMenuPortal = ContextMenuPrimitive.Portal
export const ContextMenuSub = ContextMenuPrimitive.Sub
export const ContextMenuRadioGroup = ContextMenuPrimitive.RadioGroup

export function ContextMenuContent({ className, collisionPadding = 8, ...props }: ComponentProps<typeof ContextMenuPrimitive.Content> & { 'data-testid'?: string }) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content collisionPadding={collisionPadding} className={cn(contextMenuContentClass, className)} {...props} />
    </ContextMenuPrimitive.Portal>
  )
}

export function ContextMenuSubContent({ className, sideOffset = 2, alignOffset = -4, ...props }: ComponentProps<typeof ContextMenuPrimitive.SubContent>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.SubContent sideOffset={sideOffset} alignOffset={alignOffset} collisionPadding={8} className={cn(contextMenuContentClass, className)} {...props} />
    </ContextMenuPrimitive.Portal>
  )
}

export type ContextMenuItemProps = ComponentProps<typeof ContextMenuPrimitive.Item> & {
  icon?: ReactNode
  shortcut?: string
  hint?: ReactNode
  destructive?: boolean
  inset?: boolean
  'data-testid'?: string
}

export function ContextMenuItem({ className, icon, shortcut, hint, destructive, inset, children, ...props }: ContextMenuItemProps) {
  return (
    <ContextMenuPrimitive.Item
      className={cn(menuItemClass, inset && 'pl-7', destructive && menuItemDestructiveClass, className)}
      data-destructive={destructive ? '' : undefined}
      {...props}
    >
      <MenuItemBody icon={icon} shortcut={shortcut} hint={hint}>
        {children}
      </MenuItemBody>
    </ContextMenuPrimitive.Item>
  )
}

export function ContextMenuCheckboxItem({ className, children, icon, shortcut, hint, ...props }: ComponentProps<typeof ContextMenuPrimitive.CheckboxItem> & { icon?: ReactNode; shortcut?: string; hint?: ReactNode }) {
  return (
    <ContextMenuPrimitive.CheckboxItem className={cn(menuCheckItemClass, className)} {...props}>
      <ContextMenuPrimitive.ItemIndicator className={menuIndicatorClass}>
        <Check className="size-3.5 text-brand" />
      </ContextMenuPrimitive.ItemIndicator>
      <MenuItemBody icon={icon} shortcut={shortcut} hint={hint}>
        {children}
      </MenuItemBody>
    </ContextMenuPrimitive.CheckboxItem>
  )
}

export function ContextMenuRadioItem({ className, children, icon, shortcut, hint, ...props }: ComponentProps<typeof ContextMenuPrimitive.RadioItem> & { icon?: ReactNode; shortcut?: string; hint?: ReactNode }) {
  return (
    <ContextMenuPrimitive.RadioItem className={cn(menuCheckItemClass, className)} {...props}>
      <ContextMenuPrimitive.ItemIndicator className={menuIndicatorClass}>
        <Circle className="size-2 fill-brand text-brand" />
      </ContextMenuPrimitive.ItemIndicator>
      <MenuItemBody icon={icon} shortcut={shortcut} hint={hint}>
        {children}
      </MenuItemBody>
    </ContextMenuPrimitive.RadioItem>
  )
}

export function ContextMenuLabel({ className, inset, ...props }: ComponentProps<typeof ContextMenuPrimitive.Label> & { inset?: boolean }) {
  return <ContextMenuPrimitive.Label className={cn(menuLabelClass, inset && 'pl-7', className)} {...props} />
}

export function ContextMenuSeparator({ className, ...props }: ComponentProps<typeof ContextMenuPrimitive.Separator>) {
  return <ContextMenuPrimitive.Separator className={cn(menuSeparatorClass, className)} {...props} />
}

export function ContextMenuSubTrigger({ className, icon, inset, children, ...props }: ComponentProps<typeof ContextMenuPrimitive.SubTrigger> & { icon?: ReactNode; inset?: boolean }) {
  return (
    <ContextMenuPrimitive.SubTrigger className={cn(menuSubTriggerClass, inset && 'pl-7', className)} {...props}>
      {icon && <span className="inline-flex shrink-0 items-center">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <ChevronRight className="ml-auto size-3.5" />
    </ContextMenuPrimitive.SubTrigger>
  )
}

export const ContextMenuShortcut = MenuShortcut
