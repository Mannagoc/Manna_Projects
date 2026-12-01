/**
 * useFullCalendar — drives the FullCalendar v6 `Calendar` class from React
 * without `@fullcalendar/react` (the installed wrapper is v7 and bundles its
 * own core, which cannot share the v6 plugins). The calendar is created once
 * on the container element; afterwards only options whose value changed are
 * pushed with `setOption` inside `batchRendering`. Function options
 * (callbacks, content generators) are wrapped once in stable proxies that
 * call the latest render's function, so handlers can close over fresh state
 * without re-configuring the calendar on every render.
 *
 * Usage: `const containerRef = useFullCalendar(options)` → `<div ref={containerRef} />`.
 */
import { Calendar, type CalendarOptions } from '@fullcalendar/core'
import { useLayoutEffect, useRef, type RefObject } from 'react'

type AnyFn = (...args: unknown[]) => unknown

/** Replace every function-valued option with a proxy that calls the latest version. */
function stabilise(options: CalendarOptions, latest: RefObject<CalendarOptions>): CalendarOptions {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(options)) {
    out[key] =
      typeof value === 'function'
        ? (...args: unknown[]) => {
            const current = (latest.current as Record<string, unknown>)[key]
            return typeof current === 'function' ? (current as AnyFn)(...args) : undefined
          }
        : value
  }
  return out as CalendarOptions
}

export function useFullCalendar(options: CalendarOptions): RefObject<HTMLDivElement | null> {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const calendarRef = useRef<Calendar | null>(null)
  const latest = useRef<CalendarOptions>(options)
  const applied = useRef<CalendarOptions | null>(null)

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return undefined
    const calendar = new Calendar(el, stabilise(latest.current, latest))
    applied.current = latest.current
    calendar.render()
    calendarRef.current = calendar
    return () => {
      calendar.destroy()
      calendarRef.current = null
      applied.current = null
    }
  }, [])

  useLayoutEffect(() => {
    latest.current = options
    const calendar = calendarRef.current
    const prev = applied.current
    if (!calendar || !prev) return
    applied.current = options
    const set = calendar.setOption.bind(calendar) as (name: string, value: unknown) => void
    const keys = new Set([...Object.keys(prev), ...Object.keys(options)])
    const changed: string[] = []
    for (const key of keys) {
      const next = (options as Record<string, unknown>)[key]
      const before = (prev as Record<string, unknown>)[key]
      // function options go through the stable proxies; only data options are pushed
      if (typeof next === 'function' || typeof before === 'function') continue
      if (next !== before) changed.push(key)
    }
    if (changed.length === 0) return
    calendar.batchRendering(() => {
      for (const key of changed) set(key, (options as Record<string, unknown>)[key])
    })
  }, [options])

  return containerRef
}

export default useFullCalendar
