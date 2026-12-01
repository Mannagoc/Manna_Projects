/**
 * Manna Projects UI kit — import everything from '@/components/ui'.
 * All components are token-driven (dark mode via <html data-theme="dark">),
 * keyboard accessible and pass `className` / `data-testid` through.
 */

export type { UiSize, TestIdProps } from './types'

// Buttons
export { Button } from './Button'
export type { ButtonProps } from './Button'
export { IconButton } from './IconButton'
export type { IconButtonProps } from './IconButton'
export { buttonClass, buttonBaseClass, buttonVariantClass, buttonSizeClass, iconButtonSizeClass } from './buttonStyles'
export type { ButtonVariant, ButtonSize, ButtonClassOptions } from './buttonStyles'

// Form controls
export { Label } from './Label'
export type { LabelProps } from './Label'
export { Input } from './Input'
export type { InputProps } from './Input'
export { inputBaseClass, inputSizeClass } from './inputStyles'
export { Textarea } from './Textarea'
export type { TextareaProps } from './Textarea'
export { SearchInput } from './SearchInput'
export type { SearchInputProps } from './SearchInput'
export { Select, SelectRoot, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectGroup, SelectLabel, SelectSeparator } from './Select'
export type { SelectProps, SelectOption, SelectOptionGroup, SelectTriggerProps, SelectItemProps } from './Select'
export { Checkbox } from './Checkbox'
export type { CheckboxProps } from './Checkbox'
export { Switch } from './Switch'
export type { SwitchProps } from './Switch'
export { SegmentedControl } from './SegmentedControl'
export type { SegmentedControlProps, SegmentedOption } from './SegmentedControl'
export { InlineEdit } from './InlineEdit'
export type { InlineEditProps } from './InlineEdit'

// Overlays
export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuShortcut,
} from './DropdownMenu'
export type {
  DropdownMenuContentProps,
  DropdownMenuItemProps,
  DropdownMenuCheckboxItemProps,
  DropdownMenuRadioItemProps,
  DropdownMenuSubTriggerProps,
} from './DropdownMenu'
export {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuCheckboxItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuGroup,
  ContextMenuPortal,
  ContextMenuSub,
  ContextMenuSubTrigger,
  ContextMenuSubContent,
  ContextMenuShortcut,
} from './ContextMenu'
export type { ContextMenuItemProps } from './ContextMenu'
export { MenuItemBody, MenuShortcut } from './MenuParts'
export type { MenuItemBodyProps, MenuShortcutProps } from './MenuParts'
export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor, PopoverClose } from './Popover'
export type { PopoverContentProps } from './Popover'
export {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogPortal,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from './Dialog'
export type { DialogSize, DialogContentProps, DialogTitleProps, DialogFooterProps } from './Dialog'
export { ConfirmDialog } from './ConfirmDialog'
export type { ConfirmDialogProps } from './ConfirmDialog'
export { ConfirmProvider } from './ConfirmProvider'
export { useConfirm } from './useConfirm'
export type { ConfirmOptions, ConfirmFn } from './confirmContext'
export { Tooltip, TooltipProvider } from './Tooltip'
export type { TooltipProps, TooltipProviderProps } from './Tooltip'
export { Toaster } from './Toaster'
export type { ToasterProps } from './Toaster'

// Display
export { Avatar } from './Avatar'
export type { AvatarProps, AvatarSize } from './Avatar'
export { AvatarStack } from './AvatarStack'
export type { AvatarStackProps, AvatarStackUser } from './AvatarStack'
export { Badge } from './Badge'
export type { BadgeProps, BadgeVariant } from './Badge'
export { Chip } from './Chip'
export type { ChipProps } from './Chip'
export { Kbd } from './Kbd'
export type { KbdProps } from './Kbd'
export { Shortcut } from './Shortcut'
export type { ShortcutProps } from './Shortcut'
export { Spinner } from './Spinner'
export type { SpinnerProps, SpinnerSize } from './Spinner'
export { Skeleton, SkeletonRows } from './Skeleton'
export type { SkeletonProps, SkeletonRowsProps } from './Skeleton'
export { EmptyState } from './EmptyState'
export type { EmptyStateProps } from './EmptyState'
export { ProgressBar } from './ProgressBar'
export type { ProgressBarProps } from './ProgressBar'
export { ProgressRing } from './ProgressRing'
export type { ProgressRingProps } from './ProgressRing'
export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from './Card'
export type { CardProps } from './Card'
export { KeyValue, KeyValueRow } from './KeyValue'
export type { KeyValueProps, KeyValueRowProps, KeyValueItem } from './KeyValue'
export { Separator } from './Separator'
export type { SeparatorProps } from './Separator'

// Layout
export { Tabs, TabsList, TabsTrigger, TabsContent } from './Tabs'
export type { TabsListProps, TabsTriggerProps } from './Tabs'
export type { TabsVariant } from './tabsContext'
export { ScrollArea, ScrollBar } from './ScrollArea'
export type { ScrollAreaProps } from './ScrollArea'
export { VirtualList } from './VirtualList'
export type { VirtualListProps, VirtualListHandle } from './VirtualList'
export { Collapsible } from './Collapsible'
export type { CollapsibleProps } from './Collapsible'
export { Resizable } from './Resizable'
export type { ResizableProps } from './Resizable'
