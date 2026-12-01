/**
 * FilterBuilder — rows of field / operator / value editing `FilterRule[]`
 * (domain/views applies them). Props: `rules`, `onChange(rules)`, `users?`,
 * `projects?`, `tags?`, `showProject?` (default true).
 */
import { ChevronDown, Plus, Trash, X } from 'lucide-react'
import type { AppUser, FilterField, FilterOp, FilterRule, FilterValue, Project } from '@/domain/types'
import { FILTER_FIELDS, FILTER_OPS_BY_FIELD, FILTER_OP_LABELS, PRIORITIES, TASK_STATUSES } from '@/domain/constants'
import { ME, UNASSIGNED, makeRule } from '@/domain/views'
import { Button, DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger, IconButton, Input, Select } from '@/components/ui'

export interface FilterBuilderProps {
  rules: FilterRule[]
  onChange: (rules: FilterRule[]) => void
  users?: AppUser[]
  projects?: Project[]
  tags?: string[]
  showProject?: boolean
}

interface Option {
  value: string
  label: string
}

function asList(v: FilterValue | undefined): string[] {
  if (v == null) return []
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [v]
}

function MultiSelect({ options, value, onChange, placeholder }: { options: Option[]; value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const labels = value.map((v) => options.find((o) => o.value === v)?.label ?? v)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" rightIcon={<ChevronDown />} className="min-w-[140px] max-w-[220px] justify-between">
          {labels.length > 0 ? labels.join(', ') : placeholder}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-[280px] min-w-[200px]">
        {options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o.value}
            checked={value.includes(o.value)}
            onCheckedChange={(c) => onChange(c ? [...value, o.value] : value.filter((v) => v !== o.value))}
            onSelect={(e) => e.preventDefault()}
          >
            {o.label}
          </DropdownMenuCheckboxItem>
        ))}
        {options.length === 0 && <p className="px-2 py-1.5 text-xs text-text-3">Nothing to choose from.</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function FilterBuilder({ rules, onChange, users = [], projects = [], tags = [], showProject = true }: FilterBuilderProps) {
  const fields = FILTER_FIELDS.filter((f) => showProject || f.value !== 'project')

  const update = (id: string, patch: Partial<FilterRule>) => onChange(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const remove = (id: string) => onChange(rules.filter((r) => r.id !== id))
  const add = () => onChange([...rules, makeRule('status', 'in', [])])

  const optionsFor = (field: FilterField): Option[] => {
    switch (field) {
      case 'status':
        return TASK_STATUSES.map((s) => ({ value: s.value, label: s.label }))
      case 'priority':
        return PRIORITIES.map((p) => ({ value: p.value, label: p.label }))
      case 'assignee':
        return [{ value: ME, label: 'Me' }, { value: UNASSIGNED, label: 'Unassigned' }, ...users.map((u) => ({ value: u.name, label: u.full_name }))]
      case 'tag':
        return tags.map((t) => ({ value: t, label: t }))
      case 'project':
        return projects.map((p) => ({ value: p.name, label: p.project_name }))
      default:
        return []
    }
  }

  const needsValue = (op: FilterOp) => !['is_set', 'is_not_set', 'overdue', 'today', 'tomorrow', 'this_week', 'next_7_days', 'no_date'].includes(op)

  return (
    <div className="flex w-[520px] max-w-[calc(100vw-32px)] flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-text">Filters</p>
        {rules.length > 0 && (
          <Button size="xs" variant="ghost" leftIcon={<X />} onClick={() => onChange([])}>
            Clear all
          </Button>
        )}
      </div>
      {rules.length === 0 && <p className="text-xs text-text-3">No filters. Add one to narrow the tasks shown.</p>}
      {rules.map((rule, i) => {
        const ops = FILTER_OPS_BY_FIELD[rule.field]
        const isDate = rule.field === 'due' || rule.field === 'start'
        const [a, b] = Array.isArray(rule.value) ? [rule.value[0] ?? '', rule.value[1] ?? ''] : [typeof rule.value === 'string' ? rule.value : '', '']
        return (
          <div key={rule.id} className="flex flex-wrap items-center gap-1.5">
            <span className="w-10 text-xs text-text-3">{i === 0 ? 'Where' : 'and'}</span>
            <Select
              value={rule.field}
              onValueChange={(v) => {
                const field = v as FilterField
                const firstOp = FILTER_OPS_BY_FIELD[field][0] ?? 'in'
                update(rule.id, { field, op: firstOp, value: field === 'search' ? '' : [] })
              }}
              options={fields.map((f) => ({ value: f.value, label: f.label }))}
              className="w-[130px]"
              aria-label="Field"
            />
            <Select
              value={rule.op}
              onValueChange={(v) => update(rule.id, { op: v as FilterOp, value: needsValue(v as FilterOp) ? rule.value : null })}
              options={ops.map((o) => ({ value: o, label: FILTER_OP_LABELS[o] }))}
              className="w-[150px]"
              aria-label="Operator"
            />
            {needsValue(rule.op) &&
              (rule.field === 'search' ? (
                <Input value={a} onChange={(e) => update(rule.id, { value: e.target.value })} placeholder="Text" className="w-[150px]" aria-label="Text" />
              ) : isDate ? (
                <span className="inline-flex items-center gap-1">
                  <Input type="date" value={a} onChange={(e) => update(rule.id, { value: rule.op === 'between' ? [e.target.value, b] : e.target.value })} aria-label="Date" className="w-[140px]" />
                  {rule.op === 'between' && (
                    <>
                      <span className="text-xs text-text-3">and</span>
                      <Input type="date" value={b} onChange={(e) => update(rule.id, { value: [a, e.target.value] })} aria-label="End date" className="w-[140px]" />
                    </>
                  )}
                </span>
              ) : (
                <MultiSelect options={optionsFor(rule.field)} value={asList(rule.value)} onChange={(v) => update(rule.id, { value: v })} placeholder="Choose…" />
              ))}
            <IconButton label="Remove filter" icon={<Trash />} size="xs" onClick={() => remove(rule.id)} />
          </div>
        )
      })}
      <div>
        <Button size="xs" variant="ghost" leftIcon={<Plus />} onClick={add}>
          Add filter
        </Button>
      </div>
    </div>
  )
}

export default FilterBuilder
