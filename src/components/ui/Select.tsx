import * as SelectPrimitive from '@radix-ui/react-select'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { inputBaseClass, inputSizeClass } from './inputStyles'
import { menuCheckItemClass, menuIndicatorClass, menuLabelClass, menuSeparatorClass } from './menu'
import type { UiSize } from './types'

export type SelectOption = {
  /** Must be a non-empty string (Radix rule). */
  value: string
  label: ReactNode
  icon?: ReactNode
  description?: ReactNode
  disabled?: boolean
  /** Typeahead text when `label` is not a plain string. */
  textValue?: string
}

export type SelectOptionGroup = { label?: ReactNode; options: SelectOption[] }

export type SelectProps = {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  options: SelectOption[] | SelectOptionGroup[]
  placeholder?: ReactNode
  size?: UiSize
  disabled?: boolean
  invalid?: boolean
  name?: string
  required?: boolean
  id?: string
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  align?: 'start' | 'center' | 'end'
  /** Trigger class. */
  className?: string
  contentClassName?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'data-testid'?: string
}

function isGrouped(options: SelectOption[] | SelectOptionGroup[]): options is SelectOptionGroup[] {
  return options.length > 0 && 'options' in options[0]
}

const contentClass =
  'z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-hidden ' +
  'rounded-lg border border-border bg-bg-elevated text-text shadow-popover ' +
  'origin-(--radix-select-content-transform-origin) data-[state=open]:animate-scale-in data-[state=closed]:animate-fade-out'

export const SelectRoot = SelectPrimitive.Root
export const SelectValue = SelectPrimitive.Value
export const SelectGroup = SelectPrimitive.Group

export type SelectTriggerProps = ComponentProps<typeof SelectPrimitive.Trigger> & { size?: UiSize; invalid?: boolean }

export function SelectTrigger({ className, size = 'sm', invalid, children, ...props }: SelectTriggerProps) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        inputBaseClass,
        inputSizeClass[size],
        'inline-flex items-center justify-between gap-2 text-left data-placeholder:text-text-3 [&>span:first-child]:truncate',
        className,
      )}
      aria-invalid={invalid || undefined}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown className="size-3.5 shrink-0 text-text-3" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

export function SelectContent({ className, children, position = 'popper', sideOffset = 4, ...props }: ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content position={position} sideOffset={sideOffset} collisionPadding={8} className={cn(contentClass, className)} {...props}>
        <SelectPrimitive.ScrollUpButton className="flex h-6 items-center justify-center text-text-3">
          <ChevronUp className="size-3.5" />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-1">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex h-6 items-center justify-center text-text-3">
          <ChevronDown className="size-3.5" />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

export type SelectItemProps = ComponentProps<typeof SelectPrimitive.Item> & { icon?: ReactNode; description?: ReactNode }

export function SelectItem({ className, children, icon, description, ...props }: SelectItemProps) {
  return (
    <SelectPrimitive.Item className={cn(menuCheckItemClass, description && 'h-auto py-1.5', className)} {...props}>
      <SelectPrimitive.ItemIndicator className={menuIndicatorClass}>
        <Check className="size-3.5 text-brand" />
      </SelectPrimitive.ItemIndicator>
      <SelectPrimitive.ItemText>
        <span className="inline-flex items-center gap-2">
          {icon && <span className="inline-flex shrink-0 [&_svg]:size-4">{icon}</span>}
          <span>{children}</span>
        </span>
      </SelectPrimitive.ItemText>
      {description && <span className="ml-auto pl-3 text-xs text-text-3">{description}</span>}
    </SelectPrimitive.Item>
  )
}

export function SelectLabel({ className, ...props }: ComponentProps<typeof SelectPrimitive.Label>) {
  return <SelectPrimitive.Label className={cn(menuLabelClass, className)} {...props} />
}

export function SelectSeparator({ className, ...props }: ComponentProps<typeof SelectPrimitive.Separator>) {
  return <SelectPrimitive.Separator className={cn(menuSeparatorClass, className)} {...props} />
}

/** Options-driven select (Radix). For custom layouts compose SelectRoot/SelectTrigger/SelectContent/SelectItem. */
export function Select({
  options,
  placeholder = 'Select…',
  size = 'sm',
  invalid,
  className,
  contentClassName,
  align = 'start',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'data-testid': testId,
  id,
  ...root
}: SelectProps) {
  const groups: SelectOptionGroup[] = isGrouped(options) ? options : [{ options }]
  return (
    <SelectPrimitive.Root {...root}>
      <SelectTrigger id={id} size={size} invalid={invalid} className={className} aria-label={ariaLabel} aria-labelledby={ariaLabelledBy} data-testid={testId}>
        <SelectPrimitive.Value placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className={contentClassName} align={align}>
        {groups.map((group, gi) => (
          <SelectPrimitive.Group key={gi}>
            {gi > 0 && <SelectSeparator />}
            {group.label && <SelectLabel>{group.label}</SelectLabel>}
            {group.options.map((opt) => (
              <SelectItem
                key={opt.value}
                value={opt.value}
                disabled={opt.disabled}
                icon={opt.icon}
                description={opt.description}
                textValue={opt.textValue ?? (typeof opt.label === 'string' ? opt.label : undefined)}
              >
                {opt.label}
              </SelectItem>
            ))}
          </SelectPrimitive.Group>
        ))}
      </SelectContent>
    </SelectPrimitive.Root>
  )
}
