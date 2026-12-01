/**
 * ListBulkBar — floating bar for the multi-selection (ui store `selection`):
 * set status (per task, so the §6 completion rules run), set priority (one
 * bulk update), delete (one confirmation), clear. Editors only.
 *
 * Props: `tasks` (the view's tasks, used to resolve the selected names).
 */
import { ChevronDown, CircleDot, Flag, Trash, X } from 'lucide-react'
import { useMemo } from 'react'
import type { Task } from '@/domain/types'
import { PRIORITIES, TASK_STATUSES } from '@/domain/constants'
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  IconButton,
  useConfirm,
} from '@/components/ui'
import { PriorityFlag, StatusPill } from '@/components/pickers'
import { useBulkUpdate, useDeleteTask, useSetStatus } from '@/queries/mutations'
import { useCanEdit } from '@/store/session'
import { useSelection, useUi } from '@/store/ui'

export interface ListBulkBarProps {
  tasks: Task[]
}

export function ListBulkBar({ tasks }: ListBulkBarProps) {
  const canEdit = useCanEdit()
  const selection = useSelection()
  const clearSelection = useUi((s) => s.clearSelection)
  const confirm = useConfirm()
  const setStatus = useSetStatus()
  const bulkUpdate = useBulkUpdate()
  const deleteTask = useDeleteTask()
  const selected = useMemo(() => {
    const byName = new Map(tasks.map((t) => [t.name, t]))
    return selection.map((n) => byName.get(n)).filter((t): t is Task => !!t)
  }, [selection, tasks])

  if (!canEdit || selected.length === 0) return null

  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete ${selected.length} task${selected.length === 1 ? '' : 's'}?`,
      description: 'Their comments and time entries are removed too. Tasks that still have subtasks cannot be deleted.',
      destructive: true,
      confirmLabel: 'Delete',
    })
    if (!ok) return
    for (const t of selected) deleteTask.mutate({ name: t.name })
    clearSelection()
  }

  return (
    <div
      role="toolbar"
      aria-label="Bulk actions"
      className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-card border border-border bg-bg-elevated px-2 py-1.5 shadow-popover animate-slide-up-fade"
      data-testid="bulk-bar"
      data-no-print
    >
      <span className="px-2 text-sm font-semibold text-text">
        {selected.length} selected
      </span>
      <span className="h-5 w-px bg-border" aria-hidden="true" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" leftIcon={<CircleDot />} rightIcon={<ChevronDown />}>
            Status
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" side="top">
          <DropdownMenuLabel>Set status</DropdownMenuLabel>
          {TASK_STATUSES.filter((s) => s.value !== 'Overdue').map((s) => (
            <DropdownMenuItem
              key={s.value}
              onSelect={() => {
                for (const t of selected) if (t.status !== s.value) setStatus.mutate({ name: t.name, status: s.value, previous: t.status })
              }}
            >
              <StatusPill value={s.value} size="xs" />
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" leftIcon={<Flag />} rightIcon={<ChevronDown />}>
            Priority
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" side="top">
          <DropdownMenuLabel>Set priority</DropdownMenuLabel>
          {PRIORITIES.map((p) => (
            <DropdownMenuItem key={p.value} icon={<PriorityFlag value={p.value} />} onSelect={() => bulkUpdate.mutate({ names: selected.map((t) => t.name), patch: { priority: p.value } })}>
              {p.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button size="sm" variant="ghost" leftIcon={<Trash />} onClick={() => void onDelete()} className="hover:text-danger-fg">
        Delete
      </Button>
      <span className="h-5 w-px bg-border" aria-hidden="true" />
      <IconButton label="Clear selection" icon={<X />} size="sm" onClick={clearSelection} />
    </div>
  )
}

export default ListBulkBar
