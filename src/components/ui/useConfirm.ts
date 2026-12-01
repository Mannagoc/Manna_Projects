import { useContext } from 'react'
import { ConfirmContext, type ConfirmFn, type ConfirmOptions } from './confirmContext'

let warned = false

function textOf(node: ConfirmOptions['title']): string {
  return typeof node === 'string' || typeof node === 'number' ? String(node) : ''
}

/** Fallback when no <ConfirmProvider> is mounted: native window.confirm. */
const fallbackConfirm: ConfirmFn = (options) => {
  if (!warned && import.meta.env.DEV) {
    warned = true
    console.warn('[useConfirm] No <ConfirmProvider> found above this component; falling back to window.confirm().')
  }
  const opts = typeof options === 'string' ? { title: options } : options
  const message = [textOf(opts.title), textOf(opts.description)].filter(Boolean).join('\n\n')
  if (typeof window === 'undefined') return Promise.resolve(false)
  return Promise.resolve(window.confirm(message))
}

/**
 * Promise-based confirmation:
 *   const confirm = useConfirm()
 *   if (await confirm({ title: 'Delete task?', destructive: true })) { … }
 * Requires `<ConfirmProvider>` (mounted once in providers.tsx); degrades to window.confirm.
 */
export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext) ?? fallbackConfirm
}
