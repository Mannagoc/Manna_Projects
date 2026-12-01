/** Small text helpers shared by the UI kit. */

/** "Melvin Mathew" → "MM"; "eldhose@x.com" → "EL"; "" → "?" */
export function initials(name: string | null | undefined, max = 2): string {
  const clean = (name ?? '').trim()
  if (!clean) return '?'
  const base = clean.includes('@') && !clean.includes(' ') ? clean.split('@')[0] : clean
  const words = base.split(/[\s._-]+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, max).toUpperCase()
  return words
    .slice(0, max)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

/** Truncate with an ellipsis, keeping `max` total characters. */
export function truncate(text: string, max: number): string {
  if (max <= 1) return text.length > max ? '…' : text
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** `pluralize(3, 'task')` → "3 tasks"; `pluralize(1, 'day')` → "1 day". */
export function pluralize(count: number, singular: string, plural?: string): string {
  const word = Math.abs(count) === 1 ? singular : (plural ?? `${singular}s`)
  return `${count} ${word}`
}
