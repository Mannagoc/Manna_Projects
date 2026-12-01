/**
 * ViewToolbar — search · Me mode · filter chips (+ FilterBuilder popover) ·
 * Group by · Sort · Show closed · Subtasks mode · Columns · New Task (editors).
 * Wired to `useViewState(scope)` (store/viewState) and domain/views.
 *
 * Props: `scope` ('everything' | project name), `users?`, `projects?`, `tags?`,
 * `showProjectFilter?` (Everything), `columns?` (default true), `onNewTask?`,
 * `className?`.
 */
import { ArrowUpDown, ChevronDown, Columns3, Eye, EyeOff, Funnel, Layers, ListTree, Plus, UserRound } from 'lucide-react'
import { useMemo } from 'react'
import type { AppUser, FilterRule, GroupBy, Project, SortBy, SubtasksMode } from '@/domain/types'
import { COLUMN_BY_KEY, FILTER_OP_LABELS, GROUP_BY_OPTIONS, SORT_OPTIONS, SUBTASK_MODES, TASK_COLUMNS } from '@/domain/constants'
import { ME, UNASSIGNED } from '@/domain/views'
import { GLOBAL_SEARCH_ATTR } from '@/app/shortcuts'
import { cn } from '@/lib/cn'
import {
  Button,
  Chip,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  Tooltip,
} from '@/components/ui'
import { useCanEdit } from '@/store/session'
import { useViewState } from '@/store/viewState'
import { FilterBuilder } from './FilterBuilder'

export interface ViewToolbarProps {
  scope: string
  users?: AppUser[]
  projects?: Project[]
  tags?: string[]
  showProjectFilter?: boolean
  columns?: boolean
  onNewTask?: () => void
  className?: string
}

function ruleLabel(rule: FilterRule, users: AppUser[], projects: Project[]): string {
  const field = rule.field === 'search' ? 'Name' : rule.field.charAt(0).toUpperCase() + rule.field.slice(1)
  const values = rule.value == null ? [] : Array.isArray(rule.value) ? rule.value : [rule.value]
  const pretty = values.map((v) => {
    if (rule.field === 'assignee') {
      if (v === ME) return 'Me'
      if (v === UNASSIGNED) return 'Unassigned'
      return users.find((u) => u.name === v)?.full_name ?? v
    }
    if (rule.field === 'project') return projects.find((p) => p.name === v)?.project_name ?? v
    return v
  })
  const op = FILTER_OP_LABELS[rule.op]
  return pretty.length > 0 ? `${field} ${op} ${pretty.join(', ')}` : `${field} ${op}`
}

export function ViewToolbar({ scope, users = [], projects = [], tags = [], showProjectFilter = false, columns = true, onNewTask, className }: ViewToolbarProps) {
  const canEdit = useCanEdit()
  const { state, patch, setGroupBy, setSort, setSearch, setFilters, toggleMeMode, toggleShowClosed } = useViewState(scope)
  const sortLabel = SORT_OPTIONS.find((s) => s.value === state.sortBy)?.label ?? 'Sort'
  const groupLabel = GROUP_BY_OPTIONS.find((g) => g.value === state.groupBy)?.label ?? 'Group'
  const columnOptions = useMemo(() => TASK_COLUMNS.filter((c) => !c.always && (showProjectFilter || c.key !== 'project')), [showProjectFilter])
  const searchAttr = { [GLOBAL_SEARCH_ATTR]: '' }

  return (
    <div className={cn('flex min-h-11 flex-wrap items-center gap-1.5 border-t border-border bg-bg px-4 py-1.5', className)} data-testid="view-toolbar">
      <SearchInput
        value={state.search}
        onValueChange={setSearch}
        debounceMs={150}
        placeholder="Search tasks…"
        shortcutHint="/"
        wrapperClassName="w-[220px]"
        aria-label="Search tasks"
        {...searchAttr}
      />
      <Tooltip content="Only tasks assigned to me">
        <Button size="sm" variant={state.meMode ? 'primary' : 'ghost'} leftIcon={<UserRound />} active={state.meMode} onClick={toggleMeMode} data-testid="me-mode">
          Me
        </Button>
      </Tooltip>
      <Popover>
        <PopoverTrigger asChild>
          <Button size="sm" variant={state.filters.length > 0 ? 'secondary' : 'ghost'} leftIcon={<Funnel />} data-testid="filter-button">
            Filter{state.filters.length > 0 ? ` · ${state.filters.length}` : ''}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto">
          <FilterBuilder rules={state.filters} onChange={setFilters} users={users} projects={projects} tags={tags} showProject={showProjectFilter} />
        </PopoverContent>
      </Popover>
      {state.filters.map((r) => (
        <Chip key={r.id} label={ruleLabel(r, users, projects)} color="var(--color-brand)" onRemove={() => setFilters(state.filters.filter((x) => x.id !== r.id))} className="max-w-[260px]" />
      ))}

      <div className="ml-auto flex flex-wrap items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" leftIcon={<Layers />} rightIcon={<ChevronDown />} data-testid="group-by">
              Group: {groupLabel}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Group by</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={state.groupBy} onValueChange={(v) => setGroupBy(v as GroupBy)}>
              {GROUP_BY_OPTIONS.filter((g) => showProjectFilter || g.value !== 'project').map((g) => (
                <DropdownMenuRadioItem key={g.value} value={g.value}>
                  {g.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" leftIcon={<ArrowUpDown />} rightIcon={<ChevronDown />} data-testid="sort-by">
              {sortLabel} {state.sortDir === 'asc' ? '↑' : '↓'}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Sort by</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={state.sortBy} onValueChange={(v) => setSort(v as SortBy, state.sortDir)}>
              {SORT_OPTIONS.map((s) => (
                <DropdownMenuRadioItem key={s.value} value={s.value}>
                  {s.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup value={state.sortDir} onValueChange={(v) => patch({ sortDir: v as 'asc' | 'desc' })}>
              <DropdownMenuRadioItem value="asc">Ascending</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="desc">Descending</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <Tooltip content={state.showClosed ? 'Hide closed tasks' : 'Show closed tasks'}>
          <Button size="sm" variant="ghost" leftIcon={state.showClosed ? <Eye /> : <EyeOff />} active={state.showClosed} onClick={toggleShowClosed} data-testid="show-closed">
            Closed
          </Button>
        </Tooltip>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" leftIcon={<ListTree />} rightIcon={<ChevronDown />} data-testid="subtasks-mode">
              Subtasks
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={state.subtasks} onValueChange={(v) => patch({ subtasks: v as SubtasksMode })}>
              {SUBTASK_MODES.map((m) => (
                <DropdownMenuRadioItem key={m.value} value={m.value}>
                  {m.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {columns && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost" leftIcon={<Columns3 />} rightIcon={<ChevronDown />} data-testid="columns">
                Columns
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-[360px]">
              <DropdownMenuLabel>Show columns</DropdownMenuLabel>
              {columnOptions.map((c) => (
                <DropdownMenuCheckboxItem
                  key={c.key}
                  checked={state.columns.includes(c.key)}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={(on) => {
                    const next = on ? [...state.columns, c.key] : state.columns.filter((k) => k !== c.key)
                    // keep canonical column order
                    patch({ columns: TASK_COLUMNS.map((x) => x.key).filter((k) => next.includes(k) && COLUMN_BY_KEY[k]) })
                  }}
                >
                  {c.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {canEdit && onNewTask && (
          <Button size="sm" variant="primary" leftIcon={<Plus />} onClick={onNewTask} data-testid="new-task-button">
            New Task
          </Button>
        )}
      </div>
    </div>
  )
}

export default ViewToolbar
