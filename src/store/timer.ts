/**
 * Global time tracker (one running task at a time). Persisted so a reload
 * keeps the timer running. `stop()` returns the elapsed hours; the caller
 * (TimerWidget / TaskPanel) turns that into a Timesheet via `useAddTimeEntry`.
 */
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { jsonStorage } from './storage'

export interface TimerStop {
  taskName: string
  taskSubject: string | null
  /** ISO timestamps. */
  startedAt: string
  stoppedAt: string
  /** Elapsed hours, rounded to 2 decimals (minimum 0.01 when anything elapsed). */
  hours: number
}

export interface TimerState {
  taskName: string | null
  taskSubject: string | null
  /** ISO timestamp. */
  startedAt: string | null
  /** Start on a task; a running timer on another task is stopped first and returned. */
  start(taskName: string, taskSubject?: string | null): TimerStop | null
  stop(): TimerStop | null
  /** Discard without returning hours. */
  cancel(): void
  elapsedHours(now?: number): number
  elapsedSeconds(now?: number): number
}

function hoursBetween(startIso: string, endMs: number): number {
  const start = Date.parse(startIso)
  if (!Number.isFinite(start)) return 0
  const h = Math.max(0, (endMs - start) / 3_600_000)
  const rounded = Math.round(h * 100) / 100
  return h > 0 && rounded === 0 ? 0.01 : rounded
}

export const useTimer = create<TimerState>()(
  persist(
    (set, get) => ({
      taskName: null,
      taskSubject: null,
      startedAt: null,

      start(taskName, taskSubject = null) {
        const previous = get().taskName ? get().stop() : null
        set({ taskName, taskSubject, startedAt: new Date().toISOString() })
        return previous
      },

      stop() {
        const { taskName, taskSubject, startedAt } = get()
        if (!taskName || !startedAt) return null
        const stoppedAtMs = Date.now()
        set({ taskName: null, taskSubject: null, startedAt: null })
        return { taskName, taskSubject, startedAt, stoppedAt: new Date(stoppedAtMs).toISOString(), hours: hoursBetween(startedAt, stoppedAtMs) }
      },

      cancel() {
        set({ taskName: null, taskSubject: null, startedAt: null })
      },

      elapsedHours(now = Date.now()) {
        const { startedAt } = get()
        return startedAt ? hoursBetween(startedAt, now) : 0
      },

      elapsedSeconds(now = Date.now()) {
        const { startedAt } = get()
        if (!startedAt) return 0
        const start = Date.parse(startedAt)
        return Number.isFinite(start) ? Math.max(0, Math.floor((now - start) / 1000)) : 0
      },
    }),
    {
      name: 'manna-projects.timer',
      storage: jsonStorage(),
      partialize: (s) => ({ taskName: s.taskName, taskSubject: s.taskSubject, startedAt: s.startedAt }),
    },
  ),
)

export const useTimerRunning = (): boolean => useTimer((s) => s.taskName !== null)
export const useTimerTask = (): string | null => useTimer((s) => s.taskName)
export const useIsTimerOn = (taskName: string): boolean => useTimer((s) => s.taskName === taskName)

/** Ticks once a second while the timer runs. */
export function useElapsedSeconds(): number {
  const startedAt = useTimer((s) => s.startedAt)
  const [elapsed, setElapsed] = useState(() => useTimer.getState().elapsedSeconds())
  useEffect(() => {
    if (!startedAt) {
      setElapsed(0)
      return
    }
    const tick = () => setElapsed(useTimer.getState().elapsedSeconds())
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [startedAt])
  return elapsed
}

/** "1:05:09" */
export function formatElapsed(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
