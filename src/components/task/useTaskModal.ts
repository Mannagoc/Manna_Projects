/**
 * The task modal is route-aware: `?task=<name>` on the current URL opens it
 * (ARCHITECTURE §3). `useTaskModal()` reads and writes that parameter.
 */
import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

export interface TaskModalApi {
  /** The task currently open (from `?task=`), or null. */
  openTaskName: string | null
  open: (name: string) => void
  close: () => void
}

export function useTaskModal(): TaskModalApi {
  const [params, setParams] = useSearchParams()
  const openTaskName = params.get('task')
  const open = useCallback(
    (name: string) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev)
        next.set('task', name)
        return next
      })
    },
    [setParams],
  )
  const close = useCallback(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('task')
        return next
      },
      { replace: true },
    )
  }, [setParams])
  return { openTaskName, open, close }
}

/** Shareable deep link for a task. */
export function taskDeepLink(name: string): string {
  const base = typeof window !== 'undefined' ? window.location.origin : ''
  return `${base}/task/${encodeURIComponent(name)}`
}
