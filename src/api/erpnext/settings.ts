/**
 * Per-user settings (ARCHITECTURE §14 item 27):
 * `frappe.model.utils.user_settings.save(doctype="Manna Projects", user_settings=<JSON string>)`
 * merges top-level keys; `get(doctype)` returns the JSON string. Persistence
 * to the DB runs through an hourly job, so localStorage stays the primary cache.
 */
import type { SettingsAdapter } from '../adapter'
import { SETTINGS_KEY_PREFIX } from '@/domain/constants'
import { type ErpContext, SETTINGS_DOCTYPE, bestEffort } from './context'

const US = 'frappe.model.utils.user_settings'

function parseBlob(raw: unknown): Record<string, unknown> {
  if (!raw) return {}
  if (typeof raw === 'object') return raw as Record<string, unknown>
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
  return {}
}

export function createSettings(ctx: ErpContext): SettingsAdapter {
  const memory = new Map<string, string>()

  function storageKey(user: string, key: string): string {
    return `${SETTINGS_KEY_PREFIX}.settings.${user}.${key}`
  }

  function readLocal<T>(user: string, key: string): T | null {
    const k = storageKey(user, key)
    let raw: string | null = null
    try {
      raw = ctx.storage ? ctx.storage.getItem(k) : (memory.get(k) ?? null)
    } catch {
      raw = memory.get(k) ?? null
    }
    if (raw === null) return null
    try {
      return JSON.parse(raw) as T
    } catch {
      return null
    }
  }

  function writeLocal<T>(user: string, key: string, value: T): void {
    const k = storageKey(user, key)
    const raw = JSON.stringify(value)
    try {
      if (ctx.storage) ctx.storage.setItem(k, raw)
      else memory.set(k, raw)
    } catch {
      memory.set(k, raw)
    }
  }

  return {
    async get<T>(key: string): Promise<T | null> {
      const me = await ctx.requireSession()
      const remote = await bestEffort(async () => {
        const blob = parseBlob(await ctx.client.call<unknown>(`${US}.get`, { doctype: SETTINGS_DOCTYPE }))
        return key in blob ? (blob[key] as T) : null
      }, null as T | null)
      if (remote !== null && remote !== undefined) {
        writeLocal(me.name, key, remote)
        return remote
      }
      return readLocal<T>(me.name, key)
    },

    async set<T>(key: string, value: T): Promise<void> {
      const me = await ctx.requireSession()
      writeLocal(me.name, key, value)
      await bestEffort(() => ctx.client.call(`${US}.save`, { doctype: SETTINGS_DOCTYPE, user_settings: JSON.stringify({ [key]: value }) }), null)
    },
  }
}
