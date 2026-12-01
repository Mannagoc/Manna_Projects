/**
 * ReadOnlyBanner — slim banner shown to members (`!useCanEdit()`):
 * "View only. Changes are made by the Project Manager in the daily meeting."
 * Props: `className?`.
 */
import { Eye } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useCanEdit } from '@/store/session'

export const READ_ONLY_MESSAGE = 'View only. Changes are made by the Project Manager in the daily meeting.'

export function ReadOnlyBanner({ className }: { className?: string }) {
  const canEdit = useCanEdit()
  if (canEdit) return null
  return (
    <div
      role="status"
      className={cn('flex h-8 shrink-0 items-center gap-2 border-b border-warning/30 bg-warning/10 px-4 text-xs font-medium text-warning-fg', className)}
      data-testid="read-only-banner"
      data-no-print
    >
      <Eye className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{READ_ONLY_MESSAGE}</span>
    </div>
  )
}

export default ReadOnlyBanner
