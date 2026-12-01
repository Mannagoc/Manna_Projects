import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ComponentProps, KeyboardEvent } from 'react'
import { cn } from '@/lib/cn'
import { useDebouncedCallback } from '@/lib/debounce'
import { inputBaseClass, inputSizeClass } from './inputStyles'
import { Kbd } from './Kbd'
import { Spinner } from './Spinner'
import type { UiSize } from './types'

export type SearchInputProps = Omit<ComponentProps<'input'>, 'size' | 'value' | 'defaultValue' | 'onChange'> & {
  value?: string
  defaultValue?: string
  /** Fires with the text (debounced when `debounceMs` > 0). */
  onValueChange?: (value: string) => void
  onChange?: ComponentProps<'input'>['onChange']
  /** Debounce `onValueChange` (the field itself stays responsive). Default 0. */
  debounceMs?: number
  size?: UiSize
  /** Key cap shown when empty and unfocused, e.g. "/" */
  shortcutHint?: string
  onClear?: () => void
  loading?: boolean
  wrapperClassName?: string
  'data-testid'?: string
}

/** Search field with icon, clear button, Esc-to-clear and optional debounce. */
export function SearchInput({
  value,
  defaultValue,
  onValueChange,
  onChange,
  debounceMs = 0,
  size = 'sm',
  shortcutHint,
  onClear,
  loading,
  className,
  wrapperClassName,
  placeholder = 'Search…',
  onKeyDown,
  onFocus,
  onBlur,
  'data-testid': testId,
  ...rest
}: SearchInputProps) {
  const [text, setText] = useState(value ?? defaultValue ?? '')
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const debouncedEmit = useDebouncedCallback((next: string) => onValueChange?.(next), debounceMs)

  useEffect(() => {
    if (value !== undefined) setText(value)
  }, [value])

  const emit = (next: string, immediate = false) => {
    if (debounceMs > 0 && !immediate) debouncedEmit(next)
    else {
      debouncedEmit.cancel()
      onValueChange?.(next)
    }
  }

  const clear = () => {
    setText('')
    emit('', true)
    onClear?.()
    inputRef.current?.focus()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e)
    if (e.defaultPrevented) return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (text) clear()
      else inputRef.current?.blur()
    } else if (e.key === 'Enter' && debounceMs > 0) {
      debouncedEmit.flush()
    }
  }

  const iconClass = size === 'xs' ? 'size-3' : size === 'sm' ? 'size-3.5' : 'size-4'
  const padLeft = size === 'xs' ? 'pl-6' : size === 'sm' ? 'pl-7' : 'pl-8'
  const showHint = Boolean(shortcutHint) && !focused && !text

  return (
    <div className={cn('relative', wrapperClassName)}>
      <span
        className={cn(
          'pointer-events-none absolute inset-y-0 left-0 flex items-center justify-center text-text-3',
          size === 'xs' ? 'w-6' : size === 'sm' ? 'w-7' : 'w-8',
        )}
      >
        {loading ? <Spinner size="xs" /> : <Search className={iconClass} />}
      </span>
      <input
        ref={inputRef}
        type="search"
        role="searchbox"
        placeholder={placeholder}
        value={text}
        className={cn(
          inputBaseClass,
          inputSizeClass[size],
          padLeft,
          text || showHint ? 'pr-8' : '',
          '[&::-webkit-search-cancel-button]:hidden',
          className,
        )}
        onChange={(e) => {
          setText(e.target.value)
          onChange?.(e)
          emit(e.target.value)
        }}
        onKeyDown={handleKeyDown}
        onFocus={(e) => {
          setFocused(true)
          onFocus?.(e)
        }}
        onBlur={(e) => {
          setFocused(false)
          onBlur?.(e)
        }}
        data-testid={testId}
        {...rest}
      />
      {text ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={clear}
          className={cn(
            'absolute inset-y-0 right-1 my-auto flex size-5 items-center justify-center rounded-sm text-text-3',
            'hover:bg-bg-hover hover:text-text focus-visible:outline-2 focus-visible:outline-brand',
          )}
        >
          <X className="size-3.5" />
        </button>
      ) : showHint ? (
        <Kbd className="pointer-events-none absolute inset-y-0 right-1.5 my-auto" aria-hidden="true">
          {shortcutHint}
        </Kbd>
      ) : null}
    </div>
  )
}
