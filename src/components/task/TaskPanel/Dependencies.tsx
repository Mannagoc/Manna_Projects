/**
 * Dependencies — the "Waiting on" section of the task panel: the tasks this
 * task depends on (`depends_on`), each a chip that opens the task. Editors
 * add a dependency from a searchable list of the project's other tasks and
 * remove one with ×. Children that ERPNext appended to the parent's
 * `depends_on` automatically are kept in the saved table but not shown.
 *
 * Props: `task`, `candidates` (tasks of the same project), `onOpen(name)`,
 * `readOnly`.
 */
import { GitBranch, Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { Task } from '@/domain/types'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { statusHex } from '@/lib/colors'
import { Button, IconButton, Popover, PopoverContent, PopoverTrigger, inputBaseClass } from '@/components/ui'
import { useSetDependencies } from '@/queries/mutations'

export interface DependenciesProps {
  task: Task
  candidates: Task[]
  onOpen: (name: string) => void
  readOnly: boolean
}

export function Dependencies({ task, candidates, onOpen, readOnly }: DependenciesProps) {
  const setDeps = useSetDependencies()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const byName = useMemo(() => new Map(candidates.map((t) => [t.name, t])), [candidates])
  const children = useMemo(() => new Set(candidates.filter((t) => t.parent_task === task.name).map((t) => t.name)), [candidates, task.name])
  const shown = task.dependsOn.filter((d) => !children.has(d))
  const q = query.trim().toLowerCase()
  const options = useMemo(
    () =>
      candidates
        .filter((t) => t.name !== task.name && !task.dependsOn.includes(t.name) && t.parent_task !== task.name && t.status !== 'Cancelled')
        .filter((t) => q === '' || t.subject.toLowerCase().includes(q) || t.name.toLowerCase().includes(q))
        .slice(0, 40),
    [candidates, task.name, task.dependsOn, q],
  )

  const save = (next: string[], done: string) => {
    setDeps.mutate(
      { name: task.name, dependsOn: next },
      {
        onSuccess: () => toast.success(done),
        onError: (e) => toast.error(errorMessage(e)),
      },
    )
  }
  const add = (name: string) => {
    setOpen(false)
    setQuery('')
    save([...task.dependsOn, name], 'Dependency added')
  }
  const remove = (name: string) => save(task.dependsOn.filter((d) => d !== name), 'Dependency removed')

  if (readOnly && shown.length === 0) return null

  return (
    <section className="mt-6" data-testid="task-dependencies">
      <div className="mb-1 flex items-center gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-text">
          <GitBranch className="size-4 text-text-3" aria-hidden="true" /> Waiting on
        </h2>
        {!readOnly && (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button size="xs" variant="ghost" leftIcon={<Plus />} data-testid="add-dependency">
                Add
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-2" align="start">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tasks in this project…"
                aria-label="Search tasks"
                className={cn(inputBaseClass, 'mb-2 h-8 px-2 text-sm')}
                autoFocus
              />
              <ul className="max-h-64 overflow-y-auto" role="listbox" aria-label="Tasks">
                {options.length === 0 && <li className="px-2 py-3 text-center text-sm text-text-3">{candidates.length <= 1 ? 'No other tasks in this project.' : 'No matching tasks.'}</li>}
                {options.map((t) => (
                  <li key={t.name}>
                    <button type="button" role="option" aria-selected="false" onClick={() => add(t.name)} className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm text-text hover:bg-bg-hover">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: statusHex(t.status) }} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{t.subject}</span>
                      <span className="shrink-0 text-2xs tnum text-text-3">{t.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-text-3">This task is not waiting on anything.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {shown.map((d) => {
            const dep = byName.get(d)
            const closed = dep?.status === 'Completed' || dep?.status === 'Cancelled'
            return (
              <li key={d} className="flex items-center gap-1 rounded-sm border border-border bg-bg-subtle pl-1.5 text-xs">
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: statusHex(dep?.status ?? 'Open') }} aria-hidden="true" />
                <button type="button" onClick={() => onOpen(d)} className={cn('max-w-[260px] truncate py-0.5 text-text-2 hover:text-text', closed && 'line-through')} title={dep?.subject ?? d}>
                  {dep?.subject ?? d}
                </button>
                {readOnly ? <span className="w-1" /> : <IconButton label={`Remove dependency on ${dep?.subject ?? d}`} icon={<X />} size="xs" onClick={() => remove(d)} disabled={setDeps.isPending} />}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export default Dependencies
