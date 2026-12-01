import { createJSONStorage, type StateStorage } from 'zustand/middleware'

/** localStorage with an in-memory fallback (private mode, SSR, blocked storage). */
const memory = new Map<string, string>()

export const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return window.localStorage.getItem(name)
    } catch {
      return memory.get(name) ?? null
    }
  },
  setItem: (name, value) => {
    try {
      window.localStorage.setItem(name, value)
    } catch {
      memory.set(name, value)
    }
  },
  removeItem: (name) => {
    try {
      window.localStorage.removeItem(name)
    } catch {
      memory.delete(name)
    }
  },
}

export function jsonStorage<S>() {
  return createJSONStorage<S>(() => safeStorage)
}
