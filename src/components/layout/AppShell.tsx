/**
 * AppShell — sidebar + page outlet + the global overlays: the route-aware
 * task modal (`?task=`), TimerWidget, CommandPalette, New task / New project
 * dialogs and the shortcuts dialog. Mounts the global hotkeys. Props: none.
 */
import { Suspense, useEffect } from 'react'
import { Outlet, useMatch } from 'react-router-dom'
import { useGlobalShortcuts } from '@/app/shortcuts'
import { TaskPanel } from '@/components/task/TaskPanel'
import { useTaskModal } from '@/components/task/useTaskModal'
import { useUi } from '@/store/ui'
import { CommandPalette } from './CommandPalette'
import { NewProjectDialog } from './NewProjectDialog'
import { NewTaskDialog } from './NewTaskDialog'
import { PageSkeleton } from './PageSkeleton'
import { ShortcutsDialog } from './ShortcutsDialog'
import { Sidebar } from './Sidebar'
import { TimerWidget } from './TimerWidget'

export function AppShell() {
  const { openTaskName, close } = useTaskModal()
  const projectMatch = useMatch('/project/:name/*')
  const projectName = projectMatch?.params.name ? decodeURIComponent(projectMatch.params.name) : null
  const setOpenTask = useUi((s) => s.setOpenTask)

  useGlobalShortcuts({ newTaskDefaults: projectName ? { project: projectName } : null })

  useEffect(() => {
    setOpenTask(openTaskName)
  }, [openTaskName, setOpenTask])

  return (
    <div className="flex h-screen w-full overflow-hidden bg-bg text-text">
      <Sidebar className="no-print" />
      <main className="flex min-w-0 flex-1 flex-col" id="main">
        <Suspense fallback={<PageSkeleton />}>
          <Outlet />
        </Suspense>
      </main>
      {openTaskName && <TaskPanel name={openTaskName} onClose={close} />}
      <CommandPalette />
      <NewTaskDialog />
      <NewProjectDialog />
      <ShortcutsDialog />
      <TimerWidget />
    </div>
  )
}

export default AppShell
