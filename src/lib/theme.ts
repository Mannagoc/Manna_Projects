import { useSyncExternalStore } from 'react'

/**
 * Document theme = the `data-theme` attribute on <html> (see globals.css).
 * The settings store owns the user's preference; this module only reads and
 * applies the attribute so UI-kit pieces (Toaster, charts) can follow it.
 */

export type Theme = 'light' | 'dark'
export type ThemePreference = Theme | 'system'

export const THEME_ATTRIBUTE = 'data-theme'

export function getSystemTheme(): Theme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** Theme currently applied to the document. */
export function getDocumentTheme(): Theme {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.getAttribute(THEME_ATTRIBUTE) === 'dark' ? 'dark' : 'light'
}

/** Resolve a preference and write it to <html data-theme>. Returns the resolved theme. */
export function applyDocumentTheme(preference: ThemePreference): Theme {
  const resolved: Theme = preference === 'system' ? getSystemTheme() : preference
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute(THEME_ATTRIBUTE, resolved)
    document.documentElement.style.colorScheme = resolved
  }
  return resolved
}

function subscribe(callback: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {}
  const observer = new MutationObserver(callback)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [THEME_ATTRIBUTE] })
  return () => observer.disconnect()
}

/** React hook: the applied document theme, re-rendering when the attribute changes. */
export function useDocumentTheme(): Theme {
  return useSyncExternalStore(subscribe, getDocumentTheme, () => 'light')
}
