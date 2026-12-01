/**
 * Global hotkeys (ARCHITECTURE §7):
 *   t        new task (editors)        /        focus the view search (else the palette)
 *   mod+k    command palette           ?        keyboard shortcuts dialog
 *   g h/i/e/d/r/m   go to Home / Inbox / Everything / Dashboard / Reports / Meeting
 *   esc      close modals, clear the selection
 *
 * `useGlobalShortcuts()` is mounted once by `AppShell`.
 */
import { useNavigate } from 'react-router-dom'
import type { NewTask } from '@/domain/types'
import { useHotkey } from '@/lib/keyboard'
import { useCanEdit } from '@/store/session'
import { useUi } from '@/store/ui'

/** Inputs that should receive focus on `/` mark themselves with this attribute. */
export const GLOBAL_SEARCH_ATTR = 'data-global-search'

export function focusGlobalSearch(): boolean {
  if (typeof document === 'undefined') return false
  const el = document.querySelector<HTMLInputElement>(`[${GLOBAL_SEARCH_ATTR}]`)
  if (!el) return false
  el.focus()
  el.select?.()
  return true
}

export interface GlobalShortcutOptions {
  /** Defaults for a task created with `t` (e.g. the current project). */
  newTaskDefaults?: Partial<NewTask> | null
}

export const NAVIGATION_SHORTCUTS: ReadonlyArray<{ keys: string; to: string; label: string }> = [
  { keys: 'g h', to: '/', label: 'Go to Home' },
  { keys: 'g i', to: '/inbox', label: 'Go to Inbox' },
  { keys: 'g e', to: '/everything', label: 'Go to Everything' },
  { keys: 'g d', to: '/dashboard', label: 'Go to Dashboard' },
  { keys: 'g r', to: '/reports', label: 'Go to Reports' },
  { keys: 'g m', to: '/meeting', label: 'Go to Meeting' },
]

export function useGlobalShortcuts(opts: GlobalShortcutOptions = {}): void {
  const navigate = useNavigate()
  const canEdit = useCanEdit()
  const openModal = useUi((s) => s.openModal)
  const toggleModal = useUi((s) => s.toggleModal)
  const closeAllModals = useUi((s) => s.closeAllModals)
  const clearSelection = useUi((s) => s.clearSelection)
  const setNewTaskDefaults = useUi((s) => s.setNewTaskDefaults)

  useHotkey(
    't',
    () => {
      setNewTaskDefaults(opts.newTaskDefaults ?? null)
      openModal('newTask')
    },
    { enabled: canEdit, description: 'New task', group: 'Global' },
  )
  useHotkey('mod+k', () => toggleModal('commandPalette'), { allowInInputs: true, description: 'Command palette', group: 'Global' })
  useHotkey(
    '/',
    () => {
      if (!focusGlobalSearch()) openModal('commandPalette')
    },
    { description: 'Search', group: 'Global' },
  )
  useHotkey('?', () => toggleModal('shortcuts'), { description: 'Keyboard shortcuts', group: 'Global' })
  useHotkey(
    'esc',
    () => {
      closeAllModals()
      clearSelection()
    },
    { description: 'Close / clear selection', group: 'Global', preventDefault: false },
  )
  useHotkey('g h', () => navigate('/'), { description: 'Go to Home', group: 'Navigation' })
  useHotkey('g i', () => navigate('/inbox'), { description: 'Go to Inbox', group: 'Navigation' })
  useHotkey('g e', () => navigate('/everything'), { description: 'Go to Everything', group: 'Navigation' })
  useHotkey('g d', () => navigate('/dashboard'), { description: 'Go to Dashboard', group: 'Navigation' })
  useHotkey('g r', () => navigate('/reports'), { description: 'Go to Reports', group: 'Navigation' })
  useHotkey('g m', () => navigate('/meeting'), { description: 'Go to Meeting', group: 'Navigation' })
}
