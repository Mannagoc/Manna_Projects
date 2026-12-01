import {
  AVATAR_PALETTE,
  avatarColor,
  contrastText,
  hashString,
  hexToRgb,
  hexToRgba,
  paletteIndex,
  priorityColor,
  priorityHex,
  statusColor,
  statusHex,
  statusKey,
  tint,
} from '../colors'

describe('colors', () => {
  it('maps ERPNext statuses to token keys (case-insensitive, unknown → open)', () => {
    expect(statusKey('Open')).toBe('open')
    expect(statusKey('working')).toBe('working')
    expect(statusKey('Pending Review')).toBe('review')
    expect(statusKey('OVERDUE')).toBe('overdue')
    expect(statusKey('Completed')).toBe('completed')
    expect(statusKey('Cancelled')).toBe('cancelled')
    expect(statusKey('Template')).toBe('open')
    expect(statusKey(null)).toBe('open')
  })

  it('returns theme-aware css variables and literal hex values', () => {
    expect(statusColor('Working')).toBe('var(--color-status-working)')
    expect(statusHex('Working')).toBe('#4194f6')
    expect(priorityColor('Urgent')).toBe('var(--color-priority-urgent)')
    expect(priorityHex('low')).toBe('#d8d8d8')
    expect(priorityColor(undefined)).toBe('var(--color-priority-medium)')
  })

  it('hashes deterministically and stays inside the palette', () => {
    expect(hashString('melvin')).toBe(hashString('melvin'))
    expect(hashString('melvin')).not.toBe(hashString('eldhose'))
    const index = paletteIndex('melvinmathew@mannarubber.com')
    expect(index).toBeGreaterThanOrEqual(0)
    expect(index).toBeLessThan(AVATAR_PALETTE.length)
    expect(AVATAR_PALETTE).toContain(avatarColor('melvinmathew@mannarubber.com'))
    expect(avatarColor('  Melvin@X.com ')).toBe(avatarColor('melvin@x.com'))
  })

  it('parses hex and builds rgba', () => {
    expect(hexToRgb('#7b68ee')).toEqual({ r: 123, g: 104, b: 238 })
    expect(hexToRgb('#fff')).toEqual({ r: 255, g: 255, b: 255 })
    expect(hexToRgb('#7b68eeff')).toEqual({ r: 123, g: 104, b: 238 })
    expect(hexToRgb('not-a-color')).toBeNull()
    expect(hexToRgba('#7b68ee', 0.2)).toBe('rgba(123, 104, 238, 0.2)')
    expect(hexToRgba('#7b68ee', 7)).toBe('rgba(123, 104, 238, 1)')
    expect(hexToRgba('var(--x)', 0.5)).toBe('var(--x)')
  })

  it('chooses readable text colours', () => {
    expect(contrastText('#ffffff')).toBe('#1f2128')
    expect(contrastText('#1f2128')).toBe('#ffffff')
    expect(contrastText('#7b68ee')).toBe('#ffffff')
    expect(contrastText('#ffcc00')).toBe('#1f2128')
  })

  it('builds color-mix tints for any css colour', () => {
    expect(tint('var(--color-brand)', 20)).toBe('color-mix(in srgb, var(--color-brand) 20%, transparent)')
  })
})
