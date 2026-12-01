import { SkeletonRows } from '@/components/ui'

/** Loading state used while the session restores or a page chunk loads. */
export function PageSkeleton() {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col" aria-busy="true">
      <div className="flex h-topbar shrink-0 items-center gap-3 border-b border-border px-4">
        <div className="skeleton-surface h-4 w-40 rounded-sm" />
        <div className="ml-auto skeleton-surface h-7 w-24 rounded-control" />
      </div>
      <SkeletonRows rows={8} className="px-2" />
    </div>
  )
}

export default PageSkeleton
