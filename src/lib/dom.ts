import { toast } from 'sonner'

/** DOM utilities. */

const SCROLLABLE = /(auto|scroll|overlay)/

/** Nearest ancestor that actually scrolls (null when only the document scrolls). */
export function getScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node)
    if (SCROLLABLE.test(`${style.overflowY}${style.overflowX}${style.overflow}`)) return node
    node = node.parentElement
  }
  return null
}

export type ScrollIntoViewOptions = {
  block?: 'nearest' | 'center' | 'start' | 'end'
  behavior?: ScrollBehavior
  /** Extra pixels that must be visible above/below the element. Default 0. */
  padding?: number
}

/**
 * Scroll only when the element is (partly) outside its scroll container's
 * viewport — avoids the jumpiness of unconditional scrollIntoView on keyboard
 * navigation.
 */
export function scrollIntoViewIfNeeded(el: HTMLElement | null, options: ScrollIntoViewOptions = {}): void {
  if (!el || typeof el.getBoundingClientRect !== 'function') return
  const { block = 'nearest', behavior = 'auto', padding = 0 } = options
  const parent = getScrollParent(el)
  const rect = el.getBoundingClientRect()
  const bounds = parent
    ? parent.getBoundingClientRect()
    : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth }
  const visible =
    rect.top >= bounds.top + padding &&
    rect.bottom <= bounds.bottom - padding &&
    rect.left >= bounds.left &&
    rect.right <= bounds.right
  if (visible) return
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ block, behavior })
  }
}

export type CopyOptions = {
  /** Toast message on success; `false` disables the toast. Default "Copied to clipboard". */
  message?: string | false
  /** Toast message on failure; `false` disables it. */
  errorMessage?: string | false
}

/** Copy text to the clipboard (async API with execCommand fallback) and toast the result. */
export async function copyToClipboard(text: string, options: CopyOptions = {}): Promise<boolean> {
  const { message = 'Copied to clipboard', errorMessage = 'Could not copy to clipboard' } = options
  let ok = false
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      ok = true
    }
  } catch {
    ok = false
  }
  if (!ok && typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.setAttribute('readonly', '')
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      ok = document.execCommand('copy')
      textarea.remove()
    } catch {
      ok = false
    }
  }
  if (ok) {
    if (message !== false) toast.success(message)
  } else if (errorMessage !== false) {
    toast.error(errorMessage)
  }
  return ok
}

/** Trigger a browser download for a Blob. */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Download a text file. */
export function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8'): void {
  downloadBlob(filename, new Blob([text], { type: mime }))
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

/** Focus the first focusable descendant. Returns whether something was focused. */
export function focusFirst(container: HTMLElement | null): boolean {
  const target = container?.querySelector<HTMLElement>(FOCUSABLE)
  if (!target) return false
  target.focus()
  return true
}

/** Build a same-origin URL for a Frappe file path ("/files/x.png", "/private/files/x.pdf"). */
export function fileUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined
  if (/^(https?:)?\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) return path
  return path.startsWith('/') ? path : `/${path}`
}
