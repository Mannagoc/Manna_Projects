/**
 * AssigneePicker — multi-select with search. Props: `value: string[]` (user ids),
 * `onChange(next: string[])`, `readOnly`, `users` (defaults to `useUsers()`),
 * `members` (project member ids, listed first), `max` avatars shown, `size`,
 * `showNames` (single assignee: avatar + name), `placeholder`.
 * The trigger renders an avatar stack; empty = dashed user icon.
 */
import { Command } from 'cmdk'
import { Check, Search, UserPlus, UserRound, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { AppUser } from '@/domain/types'
import { cn } from '@/lib/cn'
import { Avatar, AvatarStack, Popover, PopoverContent, PopoverTrigger, Tooltip } from '@/components/ui'
import { useUsers } from '@/queries/useUsers'
import { useCurrentUserId } from '@/store/session'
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

export interface AssigneePickerProps extends PickerBaseProps {
  value: string[]
  onChange?: (next: string[]) => void
  users?: AppUser[]
  /** Project members (shown first, under "Project members"). */
  members?: string[]
  max?: number
  showNames?: boolean
  placeholder?: string
  /** Single-select behaviour (closes after a pick, replaces the value). */
  single?: boolean
}

function avatarSize(size: PickerBaseProps['size']): 'xs' | 'sm' | 'md' {
  return size === 'md' ? 'md' : size === 'xs' ? 'xs' : 'sm'
}

export function AssigneeStack({ value, users, size = 'sm', max = 3, showNames }: { value: string[]; users: Map<string, AppUser>; size?: PickerBaseProps['size']; max?: number; showNames?: boolean }) {
  const list = value.map((id) => {
    const u = users.get(id)
    return { name: u?.full_name ?? id, seed: id, src: u?.user_image ?? null }
  })
  if (list.length === 1 && showNames) {
    const only = list[0]!
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <Avatar name={only.name} seed={only.seed} src={only.src} size={avatarSize(size)} />
        <span className="truncate text-text">{only.name}</span>
      </span>
    )
  }
  return <AvatarStack users={list} max={max} size={avatarSize(size)} />
}

export function AssigneePicker({
  value,
  onChange,
  readOnly,
  disabled,
  users: usersProp,
  members,
  max = 3,
  size = 'sm',
  showNames = false,
  placeholder = 'Assign',
  single = false,
  className,
  'data-testid': testId,
}: AssigneePickerProps) {
  const { data: fetched } = useUsers()
  const users = usersProp ?? fetched ?? []
  const userMap = useMemo(() => new Map(users.map((u) => [u.name, u])), [users])
  const me = useCurrentUserId()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const memberSet = useMemo(() => new Set(members ?? []), [members])
  const memberUsers = users.filter((u) => memberSet.has(u.name))
  const otherUsers = users.filter((u) => !memberSet.has(u.name))

  const names = value.map((id) => userMap.get(id)?.full_name ?? id)
  const tooltip = names.length > 0 ? names.join(', ') : 'Unassigned'

  const display =
    value.length > 0 ? (
      <AssigneeStack value={value} users={userMap} size={size} max={max} showNames={showNames} />
    ) : (
      <span className="inline-flex items-center gap-1.5">
        <span className={pickerEmptyIconClass(size)}>
          <UserRound />
        </span>
        {showNames && <span className="text-text-3">{placeholder}</span>}
      </span>
    )

  if (readOnly || !onChange) {
    return (
      <Tooltip content={tooltip}>
        <span className={pickerStaticClass(size, className)} data-testid={testId} aria-label={`Assignees: ${tooltip}`}>
          {display}
        </span>
      </Tooltip>
    )
  }

  const toggle = (id: string) => {
    if (single) {
      onChange(value.includes(id) ? [] : [id])
      setOpen(false)
      return
    }
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])
  }

  const renderUser = (u: AppUser) => {
    const selected = value.includes(u.name)
    return (
      <Command.Item key={u.name} value={`${u.full_name} ${u.name}`} onSelect={() => toggle(u.name)} className={commandItemClass}>
        <Avatar name={u.full_name} seed={u.name} src={u.user_image} size="xs" />
        <span className="min-w-0 flex-1 truncate">{u.full_name}</span>
        {u.name === me && <span className="text-xs text-text-3">you</span>}
        {selected && <Check className="size-3.5 text-brand" />}
      </Command.Item>
    )
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch('')
      }}
    >
      <Tooltip content={tooltip} disabled={open}>
        <PopoverTrigger asChild disabled={disabled}>
          <button type="button" aria-label={`Assignees: ${tooltip}`} className={pickerTriggerClass(size, className)} data-testid={testId}>
            {display}
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent unpadded className="w-[280px]" align="start" onOpenAutoFocus={(e) => e.preventDefault()}>
        <Command className={commandRootClass} loop>
          <div className={commandInputWrapClass}>
            <Search />
            <Command.Input autoFocus value={search} onValueChange={setSearch} placeholder="Search people…" className={commandInputClass} />
          </div>
          {value.length > 0 && !single && (
            <div className="flex flex-wrap gap-1 border-b border-border px-2 py-1.5">
              {value.map((id) => {
                const u = userMap.get(id)
                return (
                  <span key={id} className="inline-flex h-6 items-center gap-1 rounded-full bg-bg-hover pl-0.5 pr-1.5 text-xs text-text">
                    <Avatar name={u?.full_name ?? id} seed={id} src={u?.user_image} size="xs" />
                    <span className="max-w-[120px] truncate">{u?.full_name ?? id}</span>
                    <button type="button" aria-label={`Remove ${u?.full_name ?? id}`} className="rounded-full text-text-3 hover:text-text" onClick={() => toggle(id)}>
                      <X className="size-3" />
                    </button>
                  </span>
                )
              })}
            </div>
          )}
          <Command.List className={commandListClass}>
            <Command.Empty className={commandEmptyClass}>No one matches.</Command.Empty>
            {me && (
              <Command.Group className={commandGroupClass}>
                <Command.Item value="assign me __me" onSelect={() => toggle(me)} className={cn(commandItemClass, 'font-medium')}>
                  <UserPlus />
                  <span className="flex-1">{value.includes(me) ? 'Unassign me' : 'Assign me'}</span>
                  {value.includes(me) && <Check className="size-3.5 text-brand" />}
                </Command.Item>
              </Command.Group>
            )}
            {memberUsers.length > 0 && (
              <Command.Group heading="Project members" className={commandGroupClass}>
                {memberUsers.map(renderUser)}
              </Command.Group>
            )}
            <Command.Group heading={memberUsers.length > 0 ? 'Everyone else' : 'People'} className={commandGroupClass}>
              {otherUsers.map(renderUser)}
            </Command.Group>
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export default AssigneePicker
