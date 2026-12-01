import DOMPurify from 'dompurify'

/**
 * HTML helpers for content that comes from ERPNext (comments, notes, meeting
 * minutes) or from the in-app Tiptap editors.
 *
 * Mention markup (both directions):
 *   <span class="mention" data-id="user@example.com" data-label="Full Name">@Full Name</span>
 * Frappe's own Quill editor writes `data-id` + `data-value` on `.mention`
 * elements; both shapes are accepted by `extractMentionIds()`.
 */

export const MENTION_CLASS = 'mention'

const ALLOWED_TAGS = [
  'a', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'ins', 'mark', 'small', 'sub', 'sup',
  'p', 'br', 'div', 'span', 'blockquote', 'pre', 'code', 'hr',
  'ul', 'ol', 'li',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'img',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
]

const ALLOWED_ATTR = [
  'href', 'target', 'rel', 'title', 'alt', 'src', 'width', 'height',
  'class', 'colspan', 'rowspan', 'start', 'type', 'contenteditable',
  // data-* attributes (mentions) are allowed by DOMPurify's ALLOW_DATA_ATTR default.
]

let hooksInstalled = false

function installHooks(): void {
  if (hooksInstalled) return
  hooksInstalled = true
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') ?? ''
      if (/^(https?:)?\/\//i.test(href) || /^mailto:/i.test(href)) {
        node.setAttribute('target', '_blank')
        node.setAttribute('rel', 'noopener noreferrer')
      }
    }
    // Never let pasted content re-enable editing inside rendered HTML.
    if (node.hasAttribute('contenteditable')) node.setAttribute('contenteditable', 'false')
  })
}

/**
 * Sanitize untrusted HTML for rendering with `dangerouslySetInnerHTML`.
 * Keeps rich-text formatting, links (forced to open safely), images and the
 * mention span markup with its `data-*` attributes.
 */
export function sanitize(html: string | null | undefined): string {
  if (!html) return ''
  installHooks()
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: true,
    FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'button'],
    FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick'],
    RETURN_TRUSTED_TYPE: false,
  }) as string
}

const BLOCK_TAGS = /<\/(p|div|li|h[1-6]|blockquote|pre|tr|table|ul|ol|section|article|header|footer)>|<br\s*\/?>|<\/?(hr)\s*\/?>/gi

function decodeEntities(text: string): string {
  if (typeof DOMParser === 'undefined') {
    return text
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
  }
  const doc = new DOMParser().parseFromString(text, 'text/html')
  return doc.body.textContent ?? ''
}

/**
 * Plain text from HTML (for previews, notification subjects, search).
 * Block boundaries become newlines; whitespace collapses unless
 * `preserveNewlines` is set, in which case single newlines are kept.
 */
export function htmlToText(
  html: string | null | undefined,
  options: { preserveNewlines?: boolean } = {},
): string {
  if (!html) return ''
  const withBreaks = html.replace(BLOCK_TAGS, (m) => `${m}\n`)
  let text: string
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(withBreaks, 'text/html')
    for (const el of doc.querySelectorAll('script, style')) el.remove()
    text = doc.body.textContent ?? ''
  } else {
    text = decodeEntities(withBreaks.replace(/<[^>]+>/g, ''))
  }
  text = text.replace(/ /g, ' ')
  if (options.preserveNewlines) {
    return text
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  }
  return text.replace(/\s+/g, ' ').trim()
}

/** Unique mention ids (user emails) found in `.mention[data-id]` elements, in document order. */
export function extractMentionIds(html: string | null | undefined): string[] {
  if (!html) return []
  const ids: string[] = []
  const push = (id: string | null) => {
    const clean = (id ?? '').trim()
    if (clean && !ids.includes(clean)) ids.push(clean)
  }
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    for (const el of doc.querySelectorAll(`.${MENTION_CLASS}[data-id], [data-type="mention"][data-id]`)) {
      push(el.getAttribute('data-id'))
    }
    return ids
  }
  const re = /<[^>]*class="[^"]*\bmention\b[^"]*"[^>]*data-id="([^"]*)"/gi
  for (const m of html.matchAll(re)) push(m[1])
  return ids
}

/** Escape text for safe interpolation into HTML. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Build the canonical mention markup for a user. */
export function mentionMarkup(id: string, label: string): string {
  return `<span class="${MENTION_CLASS}" data-id="${escapeHtml(id)}" data-label="${escapeHtml(label)}">@${escapeHtml(label)}</span>`
}

/** Convert plain text (e.g. a textarea note) into minimal safe HTML paragraphs. */
export function textToHtml(text: string): string {
  const paragraphs = text.replace(/\r\n?/g, '\n').split(/\n{2,}/)
  return paragraphs
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('')
}
