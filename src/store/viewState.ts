/**
 * Per-scope `ViewState` (scope = 'everything' | project name), persisted
 * locally and — when signed in — mirrored to `adapter.settings` under our own
 * key (debounced), so views follow the user across devices.
 */
import { useCallback, useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ViewState } from '@/domain/types'
import { defaultViewState } from '@/domain/views'
import { SETTINGS_KEY_PREFIX } from '@/domain/constants'
import { getAdapter } from '@/api'
import { useSession } from './session'
import { jsonStorage } from './storage'

export const VIEW_STATE_SETTINGS_KEY = `${SETTINGS_KEY_PREFIX}.viewState`
export const EVERYTHING_SCOPE = 'everything'
const SYNC_DEBOUNCE_MS = 800

type Overrides = Partial<ViewState>

export interface ViewStateStore {
  states: Record<string, Overrides>
  /** Full state for a scope (defaults merged). */
  get(scope: string): ViewState
  patch(scope: string, patch: Partial<ViewState>): void
  reset(scope: string): void
  /** Replace everything (used when loading from the server). */
  replaceAll(states: Record<string, Overrides>): void
  /** True once the server copy has been merged in this session. */
  serverLoaded: boolean
  setServerLoaded(v: boolean): void
}

export function mergeViewState(scope: string, overrides: Overrides | undefined): ViewState {
  const base = defaultViewState(scope)
  if (!overrides) return base
  return { ...base, ...overrides, filters: overrides.filters ?? base.filters, columns: overrides.columns ?? base.columns }
}

export const useViewStateStore = create<ViewStateStore>()(
  persist(
    (set, get) => ({
      states: {},
      serverLoaded: false,
      get: (scope) => mergeViewState(scope, get().states[scope]),
      patch: (scope, patch) => {
        set((s) => ({ states: { ...s.states, [scope]: { ...s.states[scope], ...patch } } }))
        scheduleServerSync()
      },
      reset: (scope) => {
        set((s) => {
          const states = { ...s.states }
          delete states[scope]
          return { states }
        })
        scheduleServerSync()
      },
      replaceAll: (states) => set({ states }),
      setServerLoaded: (serverLoaded) => set({ serverLoaded }),
    }),
    { name: 'manna-projects.viewState', storage: jsonStorage(), partialize: (s) => ({ states: s.states }) },
  ),
)

// ---------------------------------------------------------------------------
// Server sync (best effort, debounced)
// ---------------------------------------------------------------------------

let syncTimer: ReturnType<typeof setTimeout> | null = null

function signedIn(): boolean {
  return useSession.getState().status === 'ready'
}

export function scheduleServerSync(delay = SYNC_DEBOUNCE_MS): void {
  if (!signedIn()) return
  if (syncTimer) clearTimeout(syncTimer)
  syncTimer = setTimeout(() => {
    syncTimer = null
    void flushServerSync()
  }, delay)
}

export async function flushServerSync(): Promise<void> {
  if (syncTimer) {
    clearTimeout(syncTimer)
    syncTimer = null
  }
  if (!signedIn()) return
  try {
    await getAdapter().settings.set(VIEW_STATE_SETTINGS_KEY, useViewStateStore.getState().states)
  } catch {
    /* local copy is the fallback */
  }
}

/** Merge the server copy over the local one (server wins per scope). Call after sign-in. */
export async function loadViewStateFromServer(): Promise<void> {
  if (!signedIn()) return
  try {
    const remote = await getAdapter().settings.get<Record<string, Overrides>>(VIEW_STATE_SETTINGS_KEY)
    if (remote && typeof remote === 'object') {
      const local = useViewStateStore.getState().states
      useViewStateStore.getState().replaceAll({ ...local, ...remote })
    }
  } catch {
    /* ignore */
  } finally {
    useViewStateStore.getState().setServerLoaded(true)
  }
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface UseViewStateResult {
  state: ViewState
  patch: (patch: Partial<ViewState>) => void
  reset: () => void
  /** Convenience setters used by the toolbar. */
  setView: (view: ViewState['view']) => void
  setGroupBy: (groupBy: ViewState['groupBy']) => void
  setSort: (sortBy: ViewState['sortBy'], sortDir?: ViewState['sortDir']) => void
  setSearch: (search: string) => void
  setFilters: (filters: ViewState['filters']) => void
  toggleMeMode: () => void
  toggleShowClosed: () => void
}

/** The persisted view state for a scope ('everything' or a project name). */
export function useViewState(scope: string): UseViewStateResult {
  const overrides = useViewStateStore((s) => s.states[scope])
  const patchStore = useViewStateStore((s) => s.patch)
  const resetStore = useViewStateStore((s) => s.reset)
  const state = useMemo(() => mergeViewState(scope, overrides), [scope, overrides])
  const patch = useCallback((p: Partial<ViewState>) => patchStore(scope, p), [patchStore, scope])
  const reset = useCallback(() => resetStore(scope), [resetStore, scope])
  return useMemo<UseViewStateResult>(
    () => ({
      state,
      patch,
      reset,
      setView: (view) => patch({ view }),
      setGroupBy: (groupBy) => patch({ groupBy }),
      setSort: (sortBy, sortDir) => patch({ sortBy, sortDir: sortDir ?? (state.sortBy === sortBy && state.sortDir === 'asc' ? 'desc' : 'asc') }),
      setSearch: (search) => patch({ search }),
      setFilters: (filters) => patch({ filters }),
      toggleMeMode: () => patch({ meMode: !state.meMode }),
      toggleShowClosed: () => patch({ showClosed: !state.showClosed }),
    }),
    [state, patch, reset],
  )
}
