/**
 * Printing helpers built on `src/styles/print.css`.
 *
 * `printElement(id)` clones the element into a `.print-root` container at the
 * end of <body> and sets `body[data-printing]`; the print stylesheet hides
 * everything else. The clone is removed once the print dialog closes.
 */

export type PrintOptions = {
  /** Temporary document title (becomes the default PDF file name). */
  title?: string
  /** Extra class names for the print root (e.g. "print-report"). */
  className?: string
}

let activeCleanup: (() => void) | null = null

function copyFormValues(source: HTMLElement, clone: HTMLElement): void {
  const srcInputs = source.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    'input, textarea, select',
  )
  const dstInputs = clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    'input, textarea, select',
  )
  srcInputs.forEach((src, i) => {
    const dst = dstInputs[i]
    if (!dst) return
    if (src instanceof HTMLInputElement && dst instanceof HTMLInputElement) {
      if (src.type === 'checkbox' || src.type === 'radio') dst.checked = src.checked
      else dst.value = src.value
    } else {
      dst.value = src.value
    }
  })
}

/** Print a single element by id. Resolves when the print dialog closes. */
export function printElement(id: string, options: PrintOptions = {}): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve()
  const source = document.getElementById(id)
  if (!source) {
    console.warn(`[print] element #${id} not found`)
    return Promise.resolve()
  }
  activeCleanup?.()

  const root = document.createElement('div')
  root.className = ['print-root', options.className].filter(Boolean).join(' ')
  const clone = source.cloneNode(true) as HTMLElement
  clone.removeAttribute('id')
  copyFormValues(source, clone)
  root.appendChild(clone)
  document.body.appendChild(root)
  document.body.setAttribute('data-printing', '')

  const previousTitle = document.title
  if (options.title) document.title = options.title

  return new Promise<void>((resolve) => {
    let done = false
    const cleanup = () => {
      if (done) return
      done = true
      activeCleanup = null
      window.removeEventListener('afterprint', cleanup)
      root.remove()
      document.body.removeAttribute('data-printing')
      document.title = previousTitle
      resolve()
    }
    activeCleanup = cleanup
    window.addEventListener('afterprint', cleanup)
    // Let the browser paint the clone before opening the dialog.
    requestAnimationFrame(() => {
      try {
        window.print()
      } finally {
        // Chrome/Firefox block in print(); Safari returns early and fires afterprint later.
        setTimeout(cleanup, 1500)
      }
    })
  })
}

/** Print the whole page (elements marked .no-print are hidden). */
export function printPage(title?: string): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  const previousTitle = document.title
  if (title) document.title = title
  return new Promise<void>((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      window.removeEventListener('afterprint', finish)
      document.title = previousTitle
      resolve()
    }
    window.addEventListener('afterprint', finish)
    requestAnimationFrame(() => {
      try {
        window.print()
      } finally {
        setTimeout(finish, 1500)
      }
    })
  })
}
