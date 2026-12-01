import { formatHotkey, formatHotkeyText, isEditableTarget, isMac, listHotkeys, matchesStep, parseHotkey, registerHotkey, resetHotkeys } from '../keyboard'

function press(key: string, init: KeyboardEventInit & { target?: Element } = {}) {
  const { target, ...rest } = init
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...rest })
  ;(target ?? document.body).dispatchEvent(event)
  return event
}

describe('keyboard.parseHotkey', () => {
  it('parses single keys and symbols', () => {
    expect(parseHotkey('t').steps).toEqual([{ key: 't', ctrl: false, alt: false, meta: false, mod: false, shift: null }])
    expect(parseHotkey('?').steps[0].key).toBe('?')
    expect(parseHotkey('/').steps[0].key).toBe('/')
    expect(parseHotkey('esc').steps[0].key).toBe('escape')
    expect(parseHotkey('space').steps[0].key).toBe(' ')
  })

  it('parses chords with modifiers', () => {
    const [step] = parseHotkey('mod+k').steps
    expect(step).toMatchObject({ key: 'k', mod: true, ctrl: false, meta: false })
    expect(parseHotkey('ctrl+shift+p').steps[0]).toMatchObject({ key: 'p', ctrl: true, shift: true })
    expect(parseHotkey('alt+ArrowDown').steps[0]).toMatchObject({ key: 'arrowdown', alt: true })
    expect(parseHotkey('ctrl++').steps[0]).toMatchObject({ key: '+', ctrl: true })
  })

  it('parses sequences', () => {
    const { steps } = parseHotkey('g h')
    expect(steps).toHaveLength(2)
    expect(steps[0].key).toBe('g')
    expect(steps[1].key).toBe('h')
  })
})

describe('keyboard.matchesStep', () => {
  it('matches letters without modifiers and rejects shifted/ctrl variants', () => {
    const [step] = parseHotkey('t').steps
    expect(matchesStep(new KeyboardEvent('keydown', { key: 't' }), step)).toBe(true)
    expect(matchesStep(new KeyboardEvent('keydown', { key: 'T', shiftKey: true }), step)).toBe(false)
    expect(matchesStep(new KeyboardEvent('keydown', { key: 't', ctrlKey: true }), step)).toBe(false)
  })

  it('ignores shift for symbol keys like ? and /', () => {
    const [q] = parseHotkey('?').steps
    expect(matchesStep(new KeyboardEvent('keydown', { key: '?', shiftKey: true }), q)).toBe(true)
    const [slash] = parseHotkey('/').steps
    expect(matchesStep(new KeyboardEvent('keydown', { key: '/' }), slash)).toBe(true)
  })

  it('resolves mod to ctrl on non-mac platforms', () => {
    expect(isMac()).toBe(false)
    const [step] = parseHotkey('mod+k').steps
    expect(matchesStep(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }), step)).toBe(true)
    expect(matchesStep(new KeyboardEvent('keydown', { key: 'k', metaKey: true }), step)).toBe(false)
    expect(matchesStep(new KeyboardEvent('keydown', { key: 'k' }), step)).toBe(false)
  })
})

describe('keyboard.isEditableTarget', () => {
  it('detects inputs, textareas and contenteditable, but not checkboxes or buttons', () => {
    const input = document.createElement('input')
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    const textarea = document.createElement('textarea')
    const button = document.createElement('button')
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    const inner = document.createElement('span')
    editable.appendChild(inner)
    document.body.append(input, checkbox, textarea, button, editable)
    expect(isEditableTarget(input)).toBe(true)
    expect(isEditableTarget(checkbox)).toBe(false)
    expect(isEditableTarget(textarea)).toBe(true)
    expect(isEditableTarget(button)).toBe(false)
    expect(isEditableTarget(inner)).toBe(true)
    expect(isEditableTarget(null)).toBe(false)
    input.remove()
    checkbox.remove()
    textarea.remove()
    button.remove()
    editable.remove()
  })
})

describe('keyboard.registerHotkey', () => {
  afterEach(() => resetHotkeys())

  it('fires single keys and prevents default', () => {
    const handler = vi.fn()
    registerHotkey('t', handler, { description: 'New task' })
    const event = press('t')
    expect(handler).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
    expect(listHotkeys()).toEqual([{ keys: 't', description: 'New task', group: undefined }])
  })

  it('fires sequences and prefers them over single keys', () => {
    const seq = vi.fn()
    const single = vi.fn()
    registerHotkey('g h', seq)
    registerHotkey('h', single)
    press('g')
    press('h')
    expect(seq).toHaveBeenCalledTimes(1)
    expect(single).not.toHaveBeenCalled()
    press('h')
    expect(single).toHaveBeenCalledTimes(1)
  })

  it('ignores editable targets unless allowInInputs', () => {
    const blocked = vi.fn()
    const allowed = vi.fn()
    registerHotkey('/', blocked)
    registerHotkey('esc', allowed, { allowInInputs: true })
    const input = document.createElement('input')
    document.body.appendChild(input)
    press('/', { target: input })
    press('Escape', { target: input })
    expect(blocked).not.toHaveBeenCalled()
    expect(allowed).toHaveBeenCalledTimes(1)
    input.remove()
  })

  it('matches chords and unregisters cleanly', () => {
    const handler = vi.fn()
    const off = registerHotkey(['mod+k', '/'], handler)
    press('k', { ctrlKey: true })
    press('/')
    expect(handler).toHaveBeenCalledTimes(2)
    off()
    press('/')
    expect(handler).toHaveBeenCalledTimes(2)
  })
})

describe('keyboard.formatHotkey', () => {
  it('formats chords and sequences for display', () => {
    expect(formatHotkey('mod+k')).toEqual([['Ctrl', 'K']])
    expect(formatHotkey('g h')).toEqual([['G'], ['H']])
    expect(formatHotkey('shift+?')).toEqual([['Shift', '?']])
    expect(formatHotkey('esc')).toEqual([['Esc']])
    expect(formatHotkeyText('g h')).toBe('G then H')
  })
})
