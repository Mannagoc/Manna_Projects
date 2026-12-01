/**
 * TaskQuickAdd — the "+ Add task" row. Click turns it into an input; Enter
 * submits (and keeps the input open for the next task), Esc cancels.
 *
 * Props: `onSubmit(subject) => Promise | void`, `label?` ("Add task"),
 * `placeholder?`, `autoFocus?` (start in edit mode), `depth?` (indent),
 * `onCancel?()`, `className?`.
 */
import { Plus } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui'

export interface TaskQuickAddProps {
  onSubmit: (subject: string) => Promise<unknown> | void
  label?: string
  placeholder?: string
  autoFocus?: boolean
  depth?: number
  onCancel?: () => void
  className?: string
}

export function TaskQuickAdd({ onSubmit, label = 'Add task', placeholder = 'Task name, then Enter', autoFocus = false, depth = 0, onCancel, className }: TaskQuickAddProps) {
  const [editing, setEditing] = useState(autoFocus)
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFocus) setEditing(true)
  }, [autoFocus])

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  const cancel = () => {
    setValue('')
    setEditing(false)
    onCancel?.()
  }

  const submit = async () => {
    const subject = value.trim()
    if (!subject || saving) return
    try {
      setSaving(true)
      await onSubmit(subject)
      setValue('')
    } catch {
      // the mutation layer already toasted; keep the text so it can be retried
    } finally {
      setSaving(false)
      // the input was disabled while saving; focus once it is enabled again
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void submit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cancel()
    }
  }

  const indent = { paddingLeft: 8 + depth * 24 }

  if (!editing) {
    return (
      <div className={cn('flex h-row items-center', className)} style={indent}>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex h-7 items-center gap-1.5 rounded-control px-2 text-sm text-text-3 hover:bg-bg-hover hover:text-text"
          data-testid="quick-add-button"
        >
          <Plus className="size-3.5" />
          {label}
        </button>
      </div>
    )
  }

  return (
    <div className={cn('flex h-row items-center gap-2 pr-2', className)} style={indent}>
      <Plus className="size-3.5 shrink-0 text-text-3" aria-hidden="true" />
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          if (!value.trim()) cancel()
        }}
        placeholder={placeholder}
        disabled={saving}
        aria-label={label}
        className="h-7 min-w-0 flex-1 rounded-control border border-brand bg-bg px-2 text-sm text-text outline-none ring-2 ring-brand/20 placeholder:text-text-3"
        data-testid="quick-add-input"
      />
      <Button size="xs" variant="primary" onClick={() => void submit()} loading={saving} disabled={!value.trim()}>
        Save
      </Button>
      <Button size="xs" variant="ghost" onClick={cancel}>
        Cancel
      </Button>
    </div>
  )
}

export default TaskQuickAdd
