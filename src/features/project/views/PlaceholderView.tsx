/**
 * PlaceholderView — shared empty state for views that a later agent fills in.
 * Props: `ViewProps` + `name`, `icon`, `description?`.
 */
import type { LucideIcon } from 'lucide-react'
import { EmptyState, SkeletonRows } from '@/components/ui'
import type { ViewProps } from '../viewTypes'

export interface PlaceholderViewProps extends ViewProps {
  name: string
  icon: LucideIcon
  description?: string
}

export function PlaceholderView({ name, icon, description, tasks, isLoading, error }: PlaceholderViewProps) {
  if (isLoading) return <SkeletonRows rows={6} className="px-2" />
  if (error) return <EmptyState icon={icon} title={`${name} could not load`} description={error instanceof Error ? error.message : 'Unknown error'} className="h-full" />
  return (
    <EmptyState
      icon={icon}
      title={`${name} view`}
      description={description ?? `${name} is coming in a later build. ${tasks.length} task${tasks.length === 1 ? '' : 's'} in scope — switch to List to work on them.`}
      className="h-full"
      data-testid={`placeholder-${name.toLowerCase()}`}
    />
  )
}

export default PlaceholderView
