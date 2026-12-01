import * as TabsPrimitive from '@radix-ui/react-tabs'
import { useContext } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { TabsVariantContext, type TabsVariant } from './tabsContext'

/**
 * Styled Radix Tabs.
 *   <Tabs defaultValue="list"><TabsList><TabsTrigger value="list" icon={<List/>} count={12}>List</TabsTrigger>…</TabsList><TabsContent value="list">…</TabsContent></Tabs>
 */

export const Tabs = TabsPrimitive.Root

export type TabsListProps = ComponentProps<typeof TabsPrimitive.List> & { variant?: TabsVariant; 'data-testid'?: string }

export function TabsList({ className, variant = 'underline', children, ...props }: TabsListProps) {
  return (
    <TabsVariantContext value={variant}>
      <TabsPrimitive.List
        className={cn(
          variant === 'underline' && 'flex items-end gap-1 border-b border-border',
          variant === 'pills' && 'inline-flex items-center gap-0.5 rounded-control border border-border bg-bg-subtle p-0.5',
          className,
        )}
        data-variant={variant}
        {...props}
      >
        {children}
      </TabsPrimitive.List>
    </TabsVariantContext>
  )
}

export type TabsTriggerProps = ComponentProps<typeof TabsPrimitive.Trigger> & {
  icon?: ReactNode
  count?: number | string
  'data-testid'?: string
}

export function TabsTrigger({ className, icon, count, children, ...props }: TabsTriggerProps) {
  const variant = useContext(TabsVariantContext)
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'group inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-text-2 outline-none transition-colors',
        'hover:text-text focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
        'disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-text [&_svg]:size-4',
        variant === 'underline' && '-mb-px h-9 border-b-2 border-transparent px-2 data-[state=active]:border-brand',
        variant === 'pills' && 'h-6 rounded-sm px-2 data-[state=active]:bg-bg-elevated data-[state=active]:shadow-xs',
        className,
      )}
      {...props}
    >
      {icon && <span className="inline-flex shrink-0 items-center">{icon}</span>}
      <span>{children}</span>
      {count !== undefined && (
        <span className="rounded-sm bg-bg-hover px-1 text-2xs font-medium leading-4 text-text-3 group-data-[state=active]:bg-brand-soft group-data-[state=active]:text-brand">
          {count}
        </span>
      )}
    </TabsPrimitive.Trigger>
  )
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn('outline-none', className)} {...props} />
}
