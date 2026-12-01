/**
 * ProjectPicker — searchable list of projects (grouped by space). Props:
 * `value: string | null` (project name), `onChange(next | null)`, `readOnly`,
 * `projects` (defaults to `useProjects()`), `allowNone`, `placeholder`, `size`.
 */
import { Command } from 'cmdk'
import { Check, FolderKanban, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Project } from '@/domain/types'
import { GENERAL_SPACE, colorForString } from '@/domain/constants'
import { cn } from '@/lib/cn'
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from '@/components/ui'
import { useProjects } from '@/queries/useProjects'
import {
  type PickerBaseProps,
  commandEmptyClass,
  commandGroupClass,
  commandInputClass,
  commandInputWrapClass,
  commandItemClass,
  commandListClass,
  commandRootClass,
  pickerEmptyIconClass,
  pickerStaticClass,
  pickerTriggerClass,
} from './pickerStyles'

export interface ProjectPickerProps extends PickerBaseProps {
  value: string | null | undefined
  onChange?: (next: string | null) => void
  projects?: Project[]
  allowNone?: boolean
  placeholder?: string
  /** Only projects with these statuses (default: all). */
  statuses?: Project['status'][]
}

export function ProjectDot({ name, className }: { name: string; className?: string }) {
  return <span className={cn('size-2.5 shrink-0 rounded-sm', className)} style={{ backgroundColor: colorForString(name) }} aria-hidden="true" />
}

export function ProjectPicker({ value, onChange, readOnly, disabled, projects: projectsProp, allowNone = false, placeholder = 'No project', statuses, size = 'sm', className, 'data-testid': testId }: ProjectPickerProps) {
  const { data: fetched } = useProjects()
  const projects = useMemo(() => {
    const list = projectsProp ?? fetched ?? []
    return statuses ? list.filter((p) => statuses.includes(p.status)) : list
  }, [projectsProp, fetched, statuses])
  const [open, setOpen] = useState(false)
  const current = projects.find((p) => p.name === value)
  const label = current?.project_name ?? value ?? placeholder

  const groups = useMemo(() => {
    const map = new Map<string, Project[]>()
    for (const p of projects) {
      const key = p.project_type ?? GENERAL_SPACE
      const list = map.get(key)
      if (list) list.push(p)
      else map.set(key, [p])
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [projects])

  const content = value ? (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-text">
      <ProjectDot name={value} />
      <span className="truncate">{label}</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5">
      <span className={pickerEmptyIconClass(size)}>
        <FolderKanban />
      </span>
      <span className="text-text-3">{placeholder}</span>
    </span>
  )

  if (readOnly || !onChange) {
    return (
      <span className={pickerStaticClass(size, className)} data-testid={testId} aria-label={`Project: ${label}`}>
        {content}
      </span>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content={label} disabled={open}>
        <PopoverTrigger asChild disabled={disabled}>
          <button type="button" aria-label={`Project: ${label}`} className={pickerTriggerClass(size, className)} data-testid={testId}>
            {content}
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent unpadded className="w-[300px]" align="start" onOpenAutoFocus={(e) => e.preventDefault()}>
        <Command className={commandRootClass} loop>
          <div className={commandInputWrapClass}>
            <Search />
            <Command.Input autoFocus placeholder="Search projects…" className={commandInputClass} />
          </div>
          <Command.List className={commandListClass}>
            <Command.Empty className={commandEmptyClass}>No projects match.</Command.Empty>
            {allowNone && (
              <Command.Group className={commandGroupClass}>
                <Command.Item
                  value="__none no project"
                  onSelect={() => {
                    onChange(null)
                    setOpen(false)
                  }}
                  className={commandItemClass}
                >
                  <X />
                  <span className="flex-1">No project</span>
                  {!value && <Check className="size-3.5 text-brand" />}
                </Command.Item>
              </Command.Group>
            )}
            {groups.map(([space, list]) => (
              <Command.Group key={space} heading={space} className={commandGroupClass}>
                {list.map((p) => (
                  <Command.Item
                    key={p.name}
                    value={`${p.project_name} ${p.name} ${space}`}
                    onSelect={() => {
                      onChange(p.name)
                      setOpen(false)
                    }}
                    className={commandItemClass}
                  >
                    <ProjectDot name={p.name} />
                    <span className="flex-1 truncate">{p.project_name}</span>
                    <span className="text-xs text-text-3">{p.name}</span>
                    {p.name === value && <Check className="size-3.5 text-brand" />}
                  </Command.Item>
                ))}
              </Command.Group>
            ))}
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export default ProjectPicker
