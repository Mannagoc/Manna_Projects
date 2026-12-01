import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import { Check, ChevronRight, Circle } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import {
  menuCheckItemClass,
  menuContentClass,
  menuIndicatorClass,
  menuItemClass,
  menuItemDestructiveClass,
  menuLabelClass,
  menuSeparatorClass,
  menuSubTriggerClass,
} from './menu'
import { MenuItemBody, MenuShortcut } from './MenuParts'

/**
 * Styled Radix DropdownMenu.
 *
 * <DropdownMenu>
 *   <DropdownMenuTrigger asChild><Button>Open</Button></DropdownMenuTrigger>
 *   <DropdownMenuContent>
 *     <DropdownMenuItem icon={<Pencil />} shortcut="e">Edit</DropdownMenuItem>
 *     <DropdownMenuSeparator />
 *     <DropdownMenuItem destructive>Delete</DropdownMenuItem>
 *   </DropdownMenuContent>
 * </DropdownMenu>
 */

export const DropdownMenu = DropdownMenuPrimitive.Root
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger
export const DropdownMenuGroup = DropdownMenuPrimitive.Group
export const DropdownMenuPortal = DropdownMenuPrimitive.Portal
export const DropdownMenuSub = DropdownMenuPrimitive.Sub
export const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup

export type DropdownMenuContentProps = ComponentProps<typeof DropdownMenuPrimitive.Content> & { 'data-testid'?: string }

export function DropdownMenuContent({ className, sideOffset = 4, align = 'start', collisionPadding = 8, ...props }: DropdownMenuContentProps) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        sideOffset={sideOffset}
        align={align}
        collisionPadding={collisionPadding}
        className={cn(menuContentClass, 'overflow-y-auto', className)}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  )
}

export function DropdownMenuSubContent({ className, sideOffset = 2, alignOffset = -4, ...props }: ComponentProps<typeof DropdownMenuPrimitive.SubContent>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.SubContent sideOffset={sideOffset} alignOffset={alignOffset} collisionPadding={8} className={cn(menuContentClass, className)} {...props} />
    </DropdownMenuPrimitive.Portal>
  )
}

export type DropdownMenuItemProps = ComponentProps<typeof DropdownMenuPrimitive.Item> & {
  icon?: ReactNode
  /** Hotkey hint, e.g. "mod+e". Display only. */
  shortcut?: string
  hint?: ReactNode
  destructive?: boolean
  /** Align with check/radio items. */
  inset?: boolean
  'data-testid'?: string
}

export function DropdownMenuItem({ className, icon, shortcut, hint, destructive, inset, children, ...props }: DropdownMenuItemProps) {
  return (
    <DropdownMenuPrimitive.Item
      className={cn(menuItemClass, inset && 'pl-7', destructive && menuItemDestructiveClass, className)}
      data-destructive={destructive ? '' : undefined}
      {...props}
    >
      <MenuItemBody icon={icon} shortcut={shortcut} hint={hint}>
        {children}
      </MenuItemBody>
    </DropdownMenuPrimitive.Item>
  )
}

export type DropdownMenuCheckboxItemProps = ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem> & {
  icon?: ReactNode
  shortcut?: string
  hint?: ReactNode
}

export function DropdownMenuCheckboxItem({ className, children, icon, shortcut, hint, ...props }: DropdownMenuCheckboxItemProps) {
  return (
    <DropdownMenuPrimitive.CheckboxItem className={cn(menuCheckItemClass, className)} {...props}>
      <DropdownMenuPrimitive.ItemIndicator className={menuIndicatorClass}>
        <Check className="size-3.5 text-brand" />
      </DropdownMenuPrimitive.ItemIndicator>
      <MenuItemBody icon={icon} shortcut={shortcut} hint={hint}>
        {children}
      </MenuItemBody>
    </DropdownMenuPrimitive.CheckboxItem>
  )
}

export type DropdownMenuRadioItemProps = ComponentProps<typeof DropdownMenuPrimitive.RadioItem> & {
  icon?: ReactNode
  shortcut?: string
  hint?: ReactNode
}

export function DropdownMenuRadioItem({ className, children, icon, shortcut, hint, ...props }: DropdownMenuRadioItemProps) {
  return (
    <DropdownMenuPrimitive.RadioItem className={cn(menuCheckItemClass, className)} {...props}>
      <DropdownMenuPrimitive.ItemIndicator className={menuIndicatorClass}>
        <Circle className="size-2 fill-brand text-brand" />
      </DropdownMenuPrimitive.ItemIndicator>
      <MenuItemBody icon={icon} shortcut={shortcut} hint={hint}>
        {children}
      </MenuItemBody>
    </DropdownMenuPrimitive.RadioItem>
  )
}

export function DropdownMenuLabel({ className, inset, ...props }: ComponentProps<typeof DropdownMenuPrimitive.Label> & { inset?: boolean }) {
  return <DropdownMenuPrimitive.Label className={cn(menuLabelClass, inset && 'pl-7', className)} {...props} />
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return <DropdownMenuPrimitive.Separator className={cn(menuSeparatorClass, className)} {...props} />
}

export type DropdownMenuSubTriggerProps = ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & { icon?: ReactNode; inset?: boolean }

export function DropdownMenuSubTrigger({ className, icon, inset, children, ...props }: DropdownMenuSubTriggerProps) {
  return (
    <DropdownMenuPrimitive.SubTrigger className={cn(menuSubTriggerClass, inset && 'pl-7', className)} {...props}>
      {icon && <span className="inline-flex shrink-0 items-center">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <ChevronRight className="ml-auto size-3.5" />
    </DropdownMenuPrimitive.SubTrigger>
  )
}

/** Shortcut hint slot for custom item layouts. */
export const DropdownMenuShortcut = MenuShortcut
