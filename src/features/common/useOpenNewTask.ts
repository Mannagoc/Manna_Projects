/**
 * `useOpenNewTask()` → `(defaults?) => void` opens the global New Task dialog
 * (AppShell) with presets such as the current project. Editors only; the
 * dialog renders nothing for members.
 */
import { useCallback } from 'react'
import type { NewTask } from '@/domain/types'
import { useUi } from '@/store/ui'

export function useOpenNewTask(): (defaults?: Partial<NewTask> | null) => void {
  const openModal = useUi((s) => s.openModal)
  const setNewTaskDefaults = useUi((s) => s.setNewTaskDefaults)
  return useCallback(
    (defaults?: Partial<NewTask> | null) => {
      setNewTaskDefaults(defaults ?? null)
      openModal('newTask', defaults ?? undefined)
    },
    [openModal, setNewTaskDefaults],
  )
}
