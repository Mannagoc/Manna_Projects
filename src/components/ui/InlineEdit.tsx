import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type InlineEditProps = {
  value: string
  /** Called with the new text when it differs from `value`. May be async. */
  onSave: (next: string) => void | Promise<void>
  /** Members: render as plain text, no edit affordance. */
  readOnly?: boolean
  placeholder?: string
  /** Textarea instead of input (Shift+Enter inserts a newline). */
  multiline?: boolean
  /** Trim before comparing/saving. Default true. */
  trim?: boolean
  /** Saving an empty value: false (default) cancels instead. */
  allowEmpty?: boolean
  selectOnEdit?: boolean
  maxLength?: number
  /** Controlled edit state. */
  editing?: boolean
  onEditingChange?: (editing: boolean) => void
  /** Accessible name for the edit control. */
  label?: string
  className?: string
  textClassName?: string
  inputClassName?: string
  /** Shown after the text in view mode (e.g. an icon). */
  suffix?: ReactNode
  'data-testid'?: string
}

/**
 * Click-to-edit text. Enter saves, Esc cancels, blur saves. Keyboard users
 * press Enter/Space on the text to start editing.
 */
export function InlineEdit({
  value,
  onSave,
  readOnly,
  placeholder = 'Untitled',
  multiline,
  trim = true,
  allowEmpty = false,
  selectOnEdit = true,
  maxLength,
  editing: editingProp,
  onEditingChange,
  label = 'Edit',
  className,
  textClassName,
  inputClassName,
  suffix,
  'data-testid': testId,
}: InlineEditProps) {
  const [editingState, setEditingState] = useState(false)
  const editing = editingProp ?? editingState
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
  const committedRef = useRef(false)

  const setEditing = (next: boolean) => {
    if (editingProp === undefined) setEditingState(next)
    onEditingChange?.(next)
  }

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])

  useEffect(() => {
    if (!editing) return
    committedRef.current = false
    const el = inputRef.current
    if (!el) return
    el.focus()
    if (selectOnEdit) el.select()
    else el.setSelectionRange(el.value.length, el.value.length)
  }, [editing, selectOnEdit])

  const start = () => {
    if (readOnly || editing) return
    setDraft(value)
    setEditing(true)
  }

  const cancel = () => {
    committedRef.current = true
    setDraft(value)
    setEditing(false)
  }

  const commit = async () => {
    if (committedRef.current) return
    committedRef.current = true
    const next = trim ? draft.trim() : draft
    if (next === value || (!next && !allowEmpty)) {
      setDraft(value)
      setEditing(false)
      return
    }
    try {
      setSaving(true)
      await onSave(next)
    } finally {
      setSaving(false)
      setEditing(false)
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cancel()
    } else if (e.key === 'Enter' && !(multiline && e.shiftKey)) {
      e.preventDefault()
      void commit()
    }
  }

  if (editing) {
    const shared = {
      value: draft,
      placeholder,
      maxLength,
      'aria-label': label,
      disabled: saving,
      onKeyDown,
      onBlur: () => void commit(),
      className: cn(
        'w-full min-w-0 rounded-sm border border-brand bg-bg px-1 -mx-1 text-inherit font-inherit leading-inherit outline-none ring-2 ring-brand/20',
        saving && 'opacity-60',
        inputClassName,
      ),
      'data-testid': testId ? `${testId}-input` : undefined,
    }
    return multiline ? (
      <textarea ref={(el) => void (inputRef.current = el)} rows={2} {...shared} onChange={(e) => setDraft(e.target.value)} className={cn(shared.className, 'resize-none')} />
    ) : (
      <input ref={(el) => void (inputRef.current = el)} type="text" {...shared} onChange={(e) => setDraft(e.target.value)} />
    )
  }

  const empty = !value
  if (readOnly) {
    return (
      <span className={cn('inline-flex min-w-0 items-center gap-1', className)} data-testid={testId}>
        <span className={cn('truncate', empty && 'text-text-3', textClassName)}>{empty ? placeholder : value}</span>
        {suffix}
      </span>
    )
  }

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={`${label}: ${value || placeholder}`}
      onClick={start}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          start()
        }
      }}
      className={cn(
        'inline-flex min-w-0 max-w-full cursor-text items-center gap-1 rounded-sm px-1 -mx-1 transition-colors',
        'hover:bg-bg-hover focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand',
        className,
      )}
      data-testid={testId}
    >
      <span className={cn('truncate', empty && 'text-text-3', textClassName)}>{empty ? placeholder : value}</span>
      {suffix}
    </span>
  )
}
