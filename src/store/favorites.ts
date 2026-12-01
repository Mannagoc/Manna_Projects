/** Starred projects (sidebar "Favorites"), persisted locally. */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { jsonStorage } from './storage'

export interface FavoritesState {
  /** Project names, in display order. */
  names: string[]
  isFavorite(name: string): boolean
  add(name: string): void
  remove(name: string): void
  toggle(name: string): void
  reorder(names: string[]): void
}

export const useFavorites = create<FavoritesState>()(
  persist(
    (set, get) => ({
      names: [],
      isFavorite: (name) => get().names.includes(name),
      add: (name) => set((s) => (s.names.includes(name) ? s : { names: [...s.names, name] })),
      remove: (name) => set((s) => ({ names: s.names.filter((n) => n !== name) })),
      toggle: (name) => set((s) => ({ names: s.names.includes(name) ? s.names.filter((n) => n !== name) : [...s.names, name] })),
      reorder: (names) => set({ names: [...new Set(names)] }),
    }),
    { name: 'manna-projects.favorites', storage: jsonStorage(), partialize: (s) => ({ names: s.names }) },
  ),
)

export const useFavoriteNames = (): string[] => useFavorites((s) => s.names)
export const useIsFavorite = (name: string): boolean => useFavorites((s) => s.names.includes(name))
