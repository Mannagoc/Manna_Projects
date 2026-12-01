import { useEffect, useMemo, useRef, useState } from 'react'

export type DebouncedFn<A extends unknown[]> = {
  (...args: A): void
  /** Drop any pending call. */
  cancel: () => void
  /** Run the pending call now (if any). */
  flush: () => void
  /** Is a call pending? */
  pending: () => boolean
}

export type DebounceOptions = {
  /** Invoke on the leading edge too. Default false. */
  leading?: boolean
  /** Invoke on the trailing edge. Default true. */
  trailing?: boolean
}

/** Classic debounce with cancel/flush. */
export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  wait = 250,
  options: DebounceOptions = {},
): DebouncedFn<A> {
  const { leading = false, trailing = true } = options
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastArgs: A | null = null

  const invoke = () => {
    const args = lastArgs
    lastArgs = null
    if (args) fn(...args)
  }

  const debounced = ((...args: A) => {
    const isFirst = timer === null
    lastArgs = args
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      if (trailing) invoke()
      else lastArgs = null
    }, wait)
    if (leading && isFirst) invoke()
  }) as DebouncedFn<A>

  debounced.cancel = () => {
    if (timer) clearTimeout(timer)
    timer = null
    lastArgs = null
  }
  debounced.flush = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
      invoke()
    }
  }
  debounced.pending = () => timer !== null
  return debounced
}

/** Returns `value` after it has stopped changing for `delay` ms. */
export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/**
 * Stable debounced callback; always calls the latest `fn`.
 * Pending calls are cancelled on unmount.
 */
export function useDebouncedCallback<A extends unknown[]>(
  fn: (...args: A) => void,
  wait = 250,
  options: DebounceOptions = {},
): DebouncedFn<A> {
  const fnRef = useRef(fn)
  useEffect(() => {
    fnRef.current = fn
  })
  const { leading = false, trailing = true } = options
  const debounced = useMemo(
    () => debounce<A>((...args) => fnRef.current(...args), wait, { leading, trailing }),
    [wait, leading, trailing],
  )
  useEffect(() => () => debounced.cancel(), [debounced])
  return debounced
}
