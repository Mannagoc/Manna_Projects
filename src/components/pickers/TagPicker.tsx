/**
 * TagPicker — search/create tags, coloured chips. Props: `value: string[]`,
 * `onChange(next)`, `readOnly`, `suggestions` (defaults to `useTags()`),
 * `max` chips shown in the trigger, `size`.
 */
import { Command } from 'cmdk'
import { Check, Plus, Search, Tag } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/cn'
import { tagColor } from '@/lib/colors'
import { Chip, Popover, PopoverContent, PopoverTrigger, Tooltip } from '@/components/ui'
import { useTags } from '@/queries/useComments'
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

export interface TagPickerProps extends PickerBaseProps {
  value: string[]
  onChange?: (next: string[]) => void
  suggestions?: string[]
  max?: number
}

export function TagChips({ value, max = 2, size = 'sm', onRemove }: { value: string[]; max?: number; size?: PickerBaseProps['size']; onRemove?: (tag: string) => void }) {
  const shown = value.slice(0, max)
  const rest = value.length - shown.length
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      {shown.map((t) => (
        <Chip key={t} label={t} color={tagColor(t)} size={size === 'xs' ? 'xs' : 'sm'} onRemove={onRemove ? () => onRemove(t) : undefined} className="max-w-[120px]" />
      ))}
      {rest > 0 && <span className="text-xs text-text-3">+{rest}</span>}
    </span>
  )
}

export function TagPicker({ value, onChange, readOnly, disabled, suggestions, max = 2, size = 'sm', className, 'data-testid': testId }: TagPickerProps) {
  const { data: fetched } = useTags()
  const all = suggestions ?? fetched ?? []
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const label = value.length > 0 ? value.join(', ') : 'No tags'
  const display =
    value.length > 0 ? (
      <TagChips value={value} max={max} size={size} />
    ) : (
      <span className={pickerEmptyIconClass(size)}>
        <Tag />
      </span>
    )

  if (readOnly || !onChange) {
    return (
      <span className={pickerStaticClass(size, className)} data-testid={testId} aria-label={`Tags: ${label}`}>
        {display}
      </span>
    )
  }

  const toggle = (tag: string) => {
    const clean = tag.trim()
    if (!clean) return
    const exists = value.some((v) => v.toLowerCase() === clean.toLowerCase())
    onChange(exists ? value.filter((v) => v.toLowerCase() !== clean.toLowerCase()) : [...value, clean])
    setSearch('')
  }

  const trimmed = search.trim()
  const canCreate = trimmed.length > 0 && !all.some((t) => t.toLowerCase() === trimmed.toLowerCase()) && !value.some((t) => t.toLowerCase() === trimmed.toLowerCase())
  const options = [...new Set([...value, ...all])]

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch('')
      }}
    >
      <Tooltip content={label} disabled={open}>
        <PopoverTrigger asChild disabled={disabled}>
          <button type="button" aria-label={`Tags: ${label}`} className={pickerTriggerClass(size, className)} data-testid={testId}>
            {display}
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent unpadded className="w-[260px]" align="start" onOpenAutoFocus={(e) => e.preventDefault()}>
        <Command className={commandRootClass} loop>
          <div className={commandInputWrapClass}>
            <Search />
            <Command.Input
              autoFocus
              value={search}
              onValueChange={setSearch}
              placeholder="Search or create tags…"
              className={commandInputClass}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canCreate) {
                  e.preventDefault()
                  toggle(trimmed)
                }
              }}
            />
          </div>
          {value.length > 0 && (
            <div className="flex flex-wrap gap-1 border-b border-border px-2 py-1.5">
              <TagChips value={value} max={value.length} onRemove={toggle} />
            </div>
          )}
          <Command.List className={commandListClass}>
            <Command.Empty className={commandEmptyClass}>{trimmed ? 'Press Enter to create.' : 'No tags yet. Type to create one.'}</Command.Empty>
            {canCreate && (
              <Command.Group className={commandGroupClass}>
                <Command.Item value={`create ${trimmed}`} onSelect={() => toggle(trimmed)} className={cn(commandItemClass, 'font-medium')}>
                  <Plus />
                  <span className="flex-1 truncate">Create “{trimmed}”</span>
                </Command.Item>
              </Command.Group>
            )}
            <Command.Group heading="Tags" className={commandGroupClass}>
              {options.map((t) => {
                const selected = value.some((v) => v.toLowerCase() === t.toLowerCase())
                return (
                  <Command.Item key={t} value={t} onSelect={() => toggle(t)} className={commandItemClass}>
                    <span className="size-2.5 rounded-full" style={{ backgroundColor: tagColor(t) }} aria-hidden="true" />
                    <span className="flex-1 truncate">{t}</span>
                    {selected && <Check className="size-3.5 text-brand" />}
                  </Command.Item>
                )
              })}
            </Command.Group>
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export default TagPicker
