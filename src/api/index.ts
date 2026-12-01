/**
 * Adapter registry: `getAdapter()` returns the mock or the ERPNext adapter
 * depending on the mode the session store last set via `setAdapterMode`.
 */
import type { AdapterMode } from '@/domain/types'
import type { DataAdapter } from './adapter'
import { createErpnextAdapter } from './erpnext'
import { type MockAdapter, createMockAdapter } from './mock/mockAdapter'

export { AdapterError, errorMessage, isAdapterError } from './adapter'
export type {
  AdapterErrorCode,
  AdminAdapter,
  AuthAdapter,
  CommentsAdapter,
  DataAdapter,
  FilesAdapter,
  FollowAdapter,
  MeetingsAdapter,
  NotificationsAdapter,
  ProjectsAdapter,
  SettingsAdapter,
  SpacesAdapter,
  TagsAdapter,
  TasksAdapter,
  TimeAdapter,
  UsersAdapter,
} from './adapter'
export type { MockAdapter } from './mock/mockAdapter'

let mode: AdapterMode = 'mock'
let mockInstance: MockAdapter | null = null
let erpnextInstance: DataAdapter | null = null

/** Listeners notified when the active mode changes (query provider resets caches). */
const listeners = new Set<(mode: AdapterMode) => void>()

export function getAdapterMode(): AdapterMode {
  return mode
}

export function setAdapterMode(next: AdapterMode): void {
  if (next === mode) return
  mode = next
  for (const l of listeners) l(next)
}

export function onAdapterModeChange(listener: (mode: AdapterMode) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The demo adapter (singleton; also exposes `reset()` and `auth.loginAs()`). */
export function getMockAdapter(): MockAdapter {
  if (!mockInstance) mockInstance = createMockAdapter()
  return mockInstance
}

export function getErpnextAdapter(): DataAdapter {
  if (!erpnextInstance) erpnextInstance = createErpnextAdapter()
  return erpnextInstance
}

/** The active adapter for the current mode. */
export function getAdapter(): DataAdapter {
  return mode === 'mock' ? getMockAdapter() : getErpnextAdapter()
}

/** Adapter for an explicit mode (used by sign-in before the mode is committed). */
export function getAdapterFor(target: AdapterMode): DataAdapter {
  return target === 'mock' ? getMockAdapter() : getErpnextAdapter()
}

/** Test hook: replace the cached instances. */
export function __setAdapters(opts: { mock?: MockAdapter | null; erpnext?: DataAdapter | null }): void {
  if ('mock' in opts) mockInstance = opts.mock ?? null
  if ('erpnext' in opts) erpnextInstance = opts.erpnext ?? null
}
