import { useCallback, useEffect, useId, useRef } from 'react'
import type { ComponentProps, ReactNode, Ref } from 'react'
import { cn } from '@/lib/cn'
import { inputBaseClass } from './inputStyles'
import { Label } from './Label'

export type TextareaProps = Omit<ComponentProps<'textarea'>, 'ref'> & {
  ref?: Ref<HTMLTextAreaElement>
  /** Grow with content between minRows and maxRows. */
  autoGrow?: boolean
  minRows?: number
  maxRows?: number
  invalid?: boolean
  label?: ReactNode
  hint?: ReactNode
  error?: ReactNode
  required?: boolean
  wrapperClassName?: string
  'data-testid'?: string
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (!ref) return
  if (typeof ref === 'function') ref(value)
  else ref.current = value
}

/** Multi-line input; `autoGrow` resizes to fit its content. */
export function Textarea({
  ref,
  autoGrow = false,
  minRows = 2,
  maxRows = 12,
  invalid,
  label,
  hint,
  error,
  required,
  className,
  wrapperClassName,
  id: idProp,
  onInput,
  value,
  defaultValue,
  rows,
  'data-testid': testId,
  ...rest
}: TextareaProps) {
  const autoId = useId()
  const id = idProp ?? autoId
  const innerRef = useRef<HTMLTextAreaElement | null>(null)
  const isInvalid = invalid || Boolean(error)
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined

  const resize = useCallback(() => {
    const el = innerRef.current
    if (!el || !autoGrow) return
    const styles = window.getComputedStyle(el)
    const lineHeight = Number.parseFloat(styles.lineHeight) || 20
    const vertical =
      (Number.parseFloat(styles.paddingTop) || 0) +
      (Number.parseFloat(styles.paddingBottom) || 0) +
      (Number.parseFloat(styles.borderTopWidth) || 0) +
      (Number.parseFloat(styles.borderBottomWidth) || 0)
    el.style.height = 'auto'
    const min = lineHeight * minRows + vertical
    const max = lineHeight * maxRows + vertical
    const next = Math.min(max, Math.max(min, el.scrollHeight))
    el.style.height = `${next}px`
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden'
  }, [autoGrow, minRows, maxRows])

  useEffect(() => {
    resize()
  }, [resize, value])

  const setRefs = useCallback(
    (el: HTMLTextAreaElement | null) => {
      innerRef.current = el
      assignRef(ref, el)
    },
    [ref],
  )

  const control = (
    <textarea
      ref={setRefs}
      id={id}
      rows={rows ?? minRows}
      value={value}
      defaultValue={defaultValue}
      className={cn(
        inputBaseClass,
        'px-2.5 py-1.5 text-sm leading-5',
        autoGrow ? 'resize-none' : 'resize-y',
        className,
      )}
      aria-invalid={isInvalid || undefined}
      aria-describedby={describedBy}
      aria-required={required || undefined}
      required={required}
      data-testid={testId}
      onInput={(e) => {
        onInput?.(e)
        resize()
      }}
      {...rest}
    />
  )

  if (!label && !hint && !error) return control

  return (
    <div className={cn('flex flex-col gap-1', wrapperClassName)}>
      {label && (
        <Label htmlFor={id} required={required}>
          {label}
        </Label>
      )}
      {control}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-danger-fg" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-text-3">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
