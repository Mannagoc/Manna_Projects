import { useEffect, useRef } from 'react'

/**
 * Keyboard shortcuts.
 *
 * Hotkey strings:
 *   "t"          single key
 *   "/"  "?"     symbol keys (shift state is ignored for symbols)
 *   "mod+k"      chord; `mod` = ⌘ on macOS, Ctrl elsewhere. Also ctrl, alt/option, shift, meta/cmd
 *   "g h"        sequence: press g, then h within 1s
 *   "shift+t"    explicit shift
 *   "esc" "enter" "space" "up" "down" "left" "right" "tab" "backspace" "delete"
 *
 * A single document-level listener dispatches to every registration. When a
 * sequence ("g h") and a single key ("h") both match, only the longest match
 * fires. Events from editable targets are ignored unless `allowInInputs`.
 */

export type HotkeyHandler = (event: KeyboardEvent) => void

export type HotkeyOptions = {
  /** Fire even when focus is inside an input / textarea / contenteditable. */
  allowInInputs?: boolean
  /** Default true. */
  enabled?: boolean
  /** Call `event.preventDefault()` when the hotkey fires. Default true. */
  preventDefault?: boolean
  /** Fire on auto-repeat (held key). Single-step hotkeys only. Default false. */
  allowRepeat?: boolean
  /** Shown in the shortcuts help (`listHotkeys()`). */
  description?: string
  /** Group label for the shortcuts help. */
  group?: string
}

export type HotkeyStep = {
  key: string
  ctrl: boolean
  alt: boolean
  meta: boolean
  mod: boolean
  /** null = unspecified (ignored for symbols, must be off for letters/digits). */
  shift: boolean | null
}

export type Hotkey = { raw: string; steps: HotkeyStep[] }

export type HotkeyInfo = { keys: string; description: string; group?: string }

const KEY_ALIASES: Record<string, string> = {
  esc: 'escape',
  return: 'enter',
  space: ' ',
  spacebar: ' ',
  up: 'arrowup',
  down: 'arrowdown',
  left: 'arrowleft',
  right: 'arrowright',
  del: 'delete',
  plus: '+',
  minus: '-',
  comma: ',',
  period: '.',
  dot: '.',
  slash: '/',
  backslash: '\\',
  question: '?',
  pgup: 'pageup',
  pgdn: 'pagedown',
}

const MODIFIER_EVENT_KEYS = new Set(['shift', 'control', 'alt', 'meta', 'os', 'altgraph', 'capslock', 'fn'])

export const SEQUENCE_WINDOW_MS = 1000

/** Normalise a key name from a hotkey string or `event.key`. */
export function normalizeKey(key: string): string {
  const lower = key.toLowerCase()
  if (lower === ' ') return ' '
  const trimmed = lower.trim()
  return KEY_ALIASES[trimmed] ?? trimmed
}

function parseStep(step: string): HotkeyStep {
  let tokens = step.split('+')
  // "ctrl++" or "+" → the key itself is "+"
  if (tokens.length > 1 && tokens[tokens.length - 1] === '') {
    tokens = tokens.slice(0, -1)
    tokens[tokens.length - 1] = '+'
  }
  const parsed: HotkeyStep = { key: '', ctrl: false, alt: false, meta: false, mod: false, shift: null }
  for (const token of tokens) {
    switch (token.trim().toLowerCase()) {
      case 'mod':
      case 'cmdorctrl':
      case 'commandorcontrol':
        parsed.mod = true
        break
      case 'ctrl':
      case 'control':
        parsed.ctrl = true
        break
      case 'alt':
      case 'option':
      case 'opt':
        parsed.alt = true
        break
      case 'shift':
        parsed.shift = true
        break
      case 'meta':
      case 'cmd':
      case 'command':
      case 'win':
      case 'super':
        parsed.meta = true
        break
      default:
        parsed.key = normalizeKey(token)
    }
  }
  return parsed
}

/** Parse "mod+k" / "g h" into steps. */
export function parseHotkey(keys: string): Hotkey {
  const steps = keys
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(parseStep)
    .filter((s) => s.key !== '')
  return { raw: keys, steps }
}

type NavigatorWithUAData = Navigator & { userAgentData?: { platform?: string } }

/** True on macOS / iOS (⌘ is the "mod" key). */
export function isMac(): boolean {
  if (typeof navigator === 'undefined') return false
  const nav = navigator as NavigatorWithUAData
  const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent || ''
  return /mac|iphone|ipad|ipod/i.test(platform)
}

const isLetterOrDigit = (key: string) => /^[a-z0-9]$/.test(key)

function eventKey(event: KeyboardEvent, step: HotkeyStep): string {
  const key = normalizeKey(event.key ?? '')
  // Option+letter on macOS yields a symbol in event.key; fall back to the physical key.
  if (step.alt && /^[a-z]$/.test(step.key)) {
    const code = event.code ?? ''
    if (code.startsWith('Key')) return code.slice(3).toLowerCase()
  }
  return key
}

/** Does a keydown event satisfy a single step? */
export function matchesStep(event: KeyboardEvent, step: HotkeyStep): boolean {
  if (eventKey(event, step) !== step.key) return false
  const mac = isMac()
  const wantCtrl = step.ctrl || (step.mod && !mac)
  const wantMeta = step.meta || (step.mod && mac)
  if (!!event.ctrlKey !== wantCtrl) return false
  if (!!event.metaKey !== wantMeta) return false
  if (!!event.altKey !== step.alt) return false
  if (step.shift !== null) {
    if (!!event.shiftKey !== step.shift) return false
  } else if (isLetterOrDigit(step.key) && event.shiftKey) {
    return false
  }
  return true
}

/** True when the event target is a text-editing element (inputs, textareas, contenteditable, ProseMirror). */
export function isEditableTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false
  const el = target as HTMLElement
  const tag = el.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase()
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color'].includes(type)
  }
  if (el.isContentEditable) return true
  return (
    el.closest(
      '[contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"], .ProseMirror, [data-hotkeys-ignore]',
    ) !== null
  )
}

type Registration = {
  id: number
  hotkey: Hotkey
  handler: HotkeyHandler
  opts: Required<Pick<HotkeyOptions, 'allowInInputs' | 'enabled' | 'preventDefault' | 'allowRepeat'>> &
    Pick<HotkeyOptions, 'description' | 'group'>
}

type HistoryEntry = { event: KeyboardEvent; time: number; editable: boolean }

const registrations = new Map<number, Registration>()
let nextId = 0
let listening = false
let history: HistoryEntry[] = []

function onKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing) return
  const rawKey = (event.key ?? '').toLowerCase()
  if (!rawKey || MODIFIER_EVENT_KEYS.has(rawKey)) return

  const editable = isEditableTarget(event.target)
  const now = Date.now()
  if (!event.repeat) {
    history = history.filter((h) => now - h.time <= SEQUENCE_WINDOW_MS)
    history.push({ event, time: now, editable })
    if (history.length > 4) history = history.slice(-4)
  }

  const matched: Registration[] = []
  let maxLen = 0
  for (const reg of registrations.values()) {
    if (!reg.opts.enabled) continue
    const steps = reg.hotkey.steps
    const n = steps.length
    if (n === 0) continue

    if (event.repeat) {
      if (n !== 1 || !reg.opts.allowRepeat) continue
      if (!matchesStep(event, steps[0])) continue
      if (editable && !reg.opts.allowInInputs) continue
      matched.push(reg)
      maxLen = Math.max(maxLen, 1)
      continue
    }

    if (history.length < n) continue
    const slice = history.slice(-n)
    let ok = true
    for (let i = 0; i < n; i++) {
      const entry = slice[i]
      if (!matchesStep(entry.event, steps[i]) || (entry.editable && !reg.opts.allowInInputs)) {
        ok = false
        break
      }
    }
    if (!ok) continue
    matched.push(reg)
    maxLen = Math.max(maxLen, n)
  }

  if (matched.length === 0) return
  const winners = matched.filter((r) => r.hotkey.steps.length === maxLen)
  if (maxLen > 1) history = []
  for (const reg of winners) {
    if (reg.opts.preventDefault) event.preventDefault()
    reg.handler(event)
  }
}

function ensureListener(): void {
  if (listening || typeof document === 'undefined') return
  document.addEventListener('keydown', onKeyDown)
  listening = true
}

function releaseListener(): void {
  if (!listening || registrations.size > 0 || typeof document === 'undefined') return
  document.removeEventListener('keydown', onKeyDown)
  listening = false
  history = []
}

/**
 * Register a hotkey outside React (e.g. in a store). Returns the unregister function.
 * `keys` may be an array of alternatives ("mod+k", "/").
 */
export function registerHotkey(
  keys: string | string[],
  handler: HotkeyHandler,
  options: HotkeyOptions = {},
): () => void {
  const list = Array.isArray(keys) ? keys : [keys]
  const opts: Registration['opts'] = {
    allowInInputs: options.allowInInputs ?? false,
    enabled: options.enabled ?? true,
    preventDefault: options.preventDefault ?? true,
    allowRepeat: options.allowRepeat ?? false,
    description: options.description,
    group: options.group,
  }
  const ids = list.map((k) => {
    const id = ++nextId
    registrations.set(id, { id, hotkey: parseHotkey(k), handler, opts })
    return id
  })
  ensureListener()
  return () => {
    for (const id of ids) registrations.delete(id)
    releaseListener()
  }
}

/**
 * React hook: bind a hotkey for the lifetime of the component.
 * The latest `handler` is always used without re-registering.
 */
export function useHotkey(
  keys: string | string[],
  handler: HotkeyHandler,
  options: HotkeyOptions = {},
): void {
  const handlerRef = useRef(handler)
  useEffect(() => {
    handlerRef.current = handler
  })
  const keyString = Array.isArray(keys) ? keys.join('|') : keys
  const { enabled = true, allowInInputs = false, preventDefault = true, allowRepeat = false, description, group } =
    options
  useEffect(() => {
    if (!enabled) return undefined
    return registerHotkey(keyString.split('|'), (e) => handlerRef.current(e), {
      enabled,
      allowInInputs,
      preventDefault,
      allowRepeat,
      description,
      group,
    })
  }, [keyString, enabled, allowInInputs, preventDefault, allowRepeat, description, group])
}

/** Currently registered, described hotkeys (for the "?" help dialog). De-duplicated. */
export function listHotkeys(): HotkeyInfo[] {
  const seen = new Set<string>()
  const out: HotkeyInfo[] = []
  for (const reg of registrations.values()) {
    if (!reg.opts.description) continue
    const id = `${reg.hotkey.raw}::${reg.opts.description}`
    if (seen.has(id)) continue
    seen.add(id)
    out.push({ keys: reg.hotkey.raw, description: reg.opts.description, group: reg.opts.group })
  }
  return out
}

/** Reset registry + sequence buffer (tests). */
export function resetHotkeys(): void {
  registrations.clear()
  history = []
  releaseListener()
}

const KEY_LABELS: Record<string, string> = {
  escape: 'Esc',
  enter: 'Enter',
  ' ': 'Space',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  backspace: '⌫',
  delete: 'Del',
  tab: 'Tab',
  pageup: 'PgUp',
  pagedown: 'PgDn',
  home: 'Home',
  end: 'End',
}

/**
 * Display labels for a hotkey, one array per step:
 *   formatHotkey('mod+k') → [['⌘', 'K']] on macOS, [['Ctrl', 'K']] elsewhere
 *   formatHotkey('g h')   → [['G'], ['H']]
 */
export function formatHotkey(keys: string): string[][] {
  const mac = isMac()
  return parseHotkey(keys).steps.map((step) => {
    const labels: string[] = []
    if (step.ctrl) labels.push(mac ? '⌃' : 'Ctrl')
    if (step.mod) labels.push(mac ? '⌘' : 'Ctrl')
    if (step.alt) labels.push(mac ? '⌥' : 'Alt')
    if (step.shift) labels.push(mac ? '⇧' : 'Shift')
    if (step.meta) labels.push(mac ? '⌘' : 'Win')
    labels.push(KEY_LABELS[step.key] ?? (step.key.length === 1 ? step.key.toUpperCase() : step.key))
    return labels
  })
}

/** One-line text form: "Ctrl+K", "G then H". */
export function formatHotkeyText(keys: string): string {
  return formatHotkey(keys)
    .map((step) => step.join('+'))
    .join(' then ')
}
