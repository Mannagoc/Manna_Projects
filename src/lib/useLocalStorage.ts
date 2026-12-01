import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Guarded localStorage helpers: never throw (private mode, quota, SSR),
 * JSON (de)serialisation, and cross-tab + same-tab synchronisation.
 */

const CHANGE_EVENT = 'manna:localstorage'

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    return null
  }
}

/** Read and parse a stored value; returns `fallback` when missing or invalid. */
export function readStorage<T>(key: string, fallback: T): T {
  const storage = getStorage()
  if (!storage) return fallback
  try {
    const raw = storage.getItem(key)
    if (raw === null) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

/** Serialise and store a value (`null`/`undefined` removes the key). Returns success. */
export function writeStorage<T>(key: string, value: T | null | undefined): boolean {
  const storage = getStorage()
  if (!storage) return false
  try {
    if (value === null || value === undefined) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify(value))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { key } }))
    }
    return true
  } catch {
    return false
  }
}

export function removeStorage(key: string): boolean {
  return writeStorage(key, null)
}

export type UseLocalStorageOptions = {
  /** Follow changes made in other tabs / other hooks. Default true. */
  sync?: boolean
}

export type SetStoredValue<T> = (value: T | ((previous: T) => T)) => void

/**
 * `const [value, setValue, remove] = useLocalStorage('key', initial)`
 * Works exactly like useState; the value persists in localStorage when available.
 */
export function useLocalStorage<T>(
  key: string,
  initialValue: T | (() => T),
  options: UseLocalStorageOptions = {},
): [T, SetStoredValue<T>, () => void] {
  const { sync = true } = options
  const initialRef = useRef(initialValue)
  const resolveInitial = useCallback((): T => {
    const init = initialRef.current
    return typeof init === 'function' ? (init as () => T)() : init
  }, [])

  const [value, setValue] = useState<T>(() => readStorage(key, resolveInitial()))

  // Re-read when the key changes.
  const keyRef = useRef(key)
  useEffect(() => {
    if (keyRef.current === key) return
    keyRef.current = key
    setValue(readStorage(key, resolveInitial()))
  }, [key, resolveInitial])

  const set = useCallback<SetStoredValue<T>>(
    (next) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
        writeStorage(key, resolved)
        return resolved
      })
    },
    [key],
  )

  const remove = useCallback(() => {
    removeStorage(key)
    setValue(resolveInitial())
  }, [key, resolveInitial])

  useEffect(() => {
    if (!sync || typeof window === 'undefined') return undefined
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === key) setValue(readStorage(key, resolveInitial()))
    }
    const onLocal = (e: Event) => {
      const detail = (e as CustomEvent<{ key: string }>).detail
      if (detail?.key === key) setValue(readStorage(key, resolveInitial()))
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(CHANGE_EVENT, onLocal)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(CHANGE_EVENT, onLocal)
    }
  }, [key, sync, resolveInitial])

  return [value, set, remove]
}
