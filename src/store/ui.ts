/**
 * UI store: sidebar, theme (applied to `<html data-theme>`), the open task
 * modal, multi-select for bulk actions and modal flags.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { NewTask } from '@/domain/types'
import { jsonStorage } from './storage'

export type Theme = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'
export type ModalKey = 'newTask' | 'newProject' | 'newSpace' | 'commandPalette' | 'shortcuts' | 'dueReason' | 'completeProject' | 'members'

export interface UiState {
  sidebarCollapsed: boolean
  setSidebarCollapsed(collapsed: boolean): void
  toggleSidebar(): void

  theme: Theme
  setTheme(theme: Theme): void

  /** Task shown in the route-aware modal (`?task=<name>`). */
  openTaskName: string | null
  setOpenTask(name: string | null): void
  clearOpenTask(): void

  /** Selected task names for the bulk action bar. */
  selection: string[]
  select(name: string): void
  deselect(name: string): void
  toggleSelect(name: string): void
  setSelection(names: string[]): void
  clearSelection(): void

  modals: Partial<Record<ModalKey, boolean>>
  /** Payload passed when a modal was opened (e.g. defaults for a new task). */
  modalPayload: Partial<Record<ModalKey, unknown>>
  openModal(key: ModalKey, payload?: unknown): void
  closeModal(key: ModalKey): void
  toggleModal(key: ModalKey): void
  closeAllModals(): void

  /** Presets for the "New task" dialog (project, parent, status group…). */
  newTaskDefaults: Partial<NewTask> | null
  setNewTaskDefaults(defaults: Partial<NewTask> | null): void
}

export const useUi = create<UiState>()(
  persist(
    (set, get) => ({
      sidebarCollapsed: false,
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      toggleSidebar: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),

      theme: 'light',
      setTheme: (theme) => {
        set({ theme })
        applyTheme(theme)
      },

      openTaskName: null,
      setOpenTask: (openTaskName) => set({ openTaskName }),
      clearOpenTask: () => set({ openTaskName: null }),

      selection: [],
      select: (name) => set((s) => (s.selection.includes(name) ? s : { selection: [...s.selection, name] })),
      deselect: (name) => set((s) => ({ selection: s.selection.filter((n) => n !== name) })),
      toggleSelect: (name) =>
        set((s) => ({ selection: s.selection.includes(name) ? s.selection.filter((n) => n !== name) : [...s.selection, name] })),
      setSelection: (names) => set({ selection: [...new Set(names)] }),
      clearSelection: () => set((s) => (s.selection.length === 0 ? s : { selection: [] })),

      modals: {},
      modalPayload: {},
      openModal: (key, payload) =>
        set((s) => ({ modals: { ...s.modals, [key]: true }, modalPayload: { ...s.modalPayload, [key]: payload } })),
      closeModal: (key) =>
        set((s) => {
          const payload = { ...s.modalPayload }
          delete payload[key]
          return { modals: { ...s.modals, [key]: false }, modalPayload: payload }
        }),
      toggleModal: (key) => set((s) => ({ modals: { ...s.modals, [key]: !s.modals[key] } })),
      closeAllModals: () => set({ modals: {}, modalPayload: {} }),

      newTaskDefaults: null,
      setNewTaskDefaults: (newTaskDefaults) => set({ newTaskDefaults }),
    }),
    {
      name: 'manna-projects.ui',
      storage: jsonStorage(),
      partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed, theme: s.theme }),
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(state.theme)
      },
    },
  ),
)

// ---------------------------------------------------------------------------
// Theme helpers
// ---------------------------------------------------------------------------

function systemPrefersDark(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
  } catch {
    return false
  }
}

export function resolveTheme(theme: Theme): ResolvedTheme {
  if (theme === 'system') return systemPrefersDark() ? 'dark' : 'light'
  return theme
}

/** Sets `<html data-theme="light|dark">` (+ `color-scheme`). */
export function applyTheme(theme: Theme): ResolvedTheme {
  const resolved = resolveTheme(theme)
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved
    document.documentElement.style.colorScheme = resolved
  }
  return resolved
}

/** Apply the stored theme now and follow OS changes while `theme === 'system'`. Returns an unsubscribe. */
export function initTheme(): () => void {
  applyTheme(useUi.getState().theme)
  let mq: MediaQueryList | null = null
  try {
    mq = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
  } catch {
    mq = null
  }
  const onChange = () => {
    if (useUi.getState().theme === 'system') applyTheme('system')
  }
  mq?.addEventListener?.('change', onChange)
  const unsub = useUi.subscribe((s, prev) => {
    if (s.theme !== prev.theme) applyTheme(s.theme)
  })
  return () => {
    mq?.removeEventListener?.('change', onChange)
    unsub()
  }
}

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------

export const useSidebarCollapsed = (): boolean => useUi((s) => s.sidebarCollapsed)
export const useTheme = (): Theme => useUi((s) => s.theme)
export const useOpenTaskName = (): string | null => useUi((s) => s.openTaskName)
export const useSelection = (): string[] => useUi((s) => s.selection)
export const useIsSelected = (name: string): boolean => useUi((s) => s.selection.includes(name))
export const useSelectionCount = (): number => useUi((s) => s.selection.length)
export const useModalOpen = (key: ModalKey): boolean => useUi((s) => s.modals[key] === true)
export function useModalPayload<T>(key: ModalKey): T | undefined {
  return useUi((s) => s.modalPayload[key] as T | undefined)
}
