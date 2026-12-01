/**
 * ComingSoonPage — shared shell for features a later build fills in: a Topbar
 * with the page breadcrumb and an EmptyState naming the feature with a
 * one-line description of what is coming.
 *
 * Props: `title`, `icon` (lucide icon), `description`, `breadcrumb?`
 * (defaults to `[{ label: title }]`), `action?`, `children?` (extra content
 * under the empty state), `testId?`.
 */
import type { LucideIcon } from 'lucide-react'
import { createElement, type ReactNode } from 'react'
import { EmptyState } from '@/components/ui'
import { Topbar, type BreadcrumbItem } from '@/components/layout/Topbar'

export interface ComingSoonPageProps {
  title: string
  icon: LucideIcon
  description: string
  breadcrumb?: BreadcrumbItem[]
  action?: ReactNode
  children?: ReactNode
  testId?: string
}

export function ComingSoonPage({ title, icon, description, breadcrumb, action, children, testId }: ComingSoonPageProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid={testId}>
      <Topbar breadcrumb={breadcrumb ?? [{ label: title, icon: createElement(icon) }]} />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto">
        <EmptyState icon={icon} title={title} description={description} action={action} data-testid={testId ? `${testId}-empty` : undefined} />
        {children}
      </div>
    </div>
  )
}

export default ComingSoonPage
