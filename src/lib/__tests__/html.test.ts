import { escapeHtml, extractMentionIds, htmlToText, mentionMarkup, sanitize, textToHtml } from '../html'

describe('html.sanitize', () => {
  it('strips scripts and event handlers but keeps formatting', () => {
    const out = sanitize('<p onclick="x()">Hi <b>there</b><script>alert(1)</script><img src=x onerror=alert(1)></p>')
    expect(out).not.toContain('script')
    expect(out).not.toContain('onerror')
    expect(out).not.toContain('onclick')
    expect(out).toContain('<b>there</b>')
  })

  it('keeps the mention markup with its data attributes', () => {
    const out = sanitize(mentionMarkup('eldhose@mannarubber.com', 'Eldhose Alias'))
    expect(out).toContain('class="mention"')
    expect(out).toContain('data-id="eldhose@mannarubber.com"')
    expect(out).toContain('data-label="Eldhose Alias"')
    expect(out).toContain('@Eldhose Alias')
  })

  it('forces external links to open safely and drops javascript: urls', () => {
    const out = sanitize('<a href="https://example.com">x</a><a href="javascript:alert(1)">y</a>')
    expect(out).toContain('target="_blank"')
    expect(out).toContain('rel="noopener noreferrer"')
    expect(out).not.toContain('javascript:')
  })

  it('removes style attributes and dangerous tags', () => {
    const out = sanitize('<p style="color:red">a</p><iframe src="https://x"></iframe><style>p{}</style>')
    expect(out).not.toContain('style=')
    expect(out).not.toContain('iframe')
    expect(out).not.toContain('<style')
  })

  it('handles empty input', () => {
    expect(sanitize('')).toBe('')
    expect(sanitize(null)).toBe('')
    expect(sanitize(undefined)).toBe('')
  })
})

describe('html.htmlToText', () => {
  it('collapses whitespace and strips tags', () => {
    expect(htmlToText('<p>Hello   <b>world</b></p><p>Second</p>')).toBe('Hello world Second')
  })

  it('keeps newlines when asked', () => {
    expect(htmlToText('<p>One</p><p>Two<br>Three</p>', { preserveNewlines: true })).toBe('One\nTwo\nThree')
  })

  it('decodes entities', () => {
    expect(htmlToText('Fish &amp; chips&nbsp;now')).toBe('Fish & chips now')
  })
})

describe('html.extractMentionIds', () => {
  it('returns unique ids in order (app and Frappe/Quill markup)', () => {
    const html =
      '<p>' +
      mentionMarkup('a@x.com', 'A') +
      ' and <span class="mention" data-id="b@x.com" data-value="B" data-denotation-char="@">@B</span> and ' +
      mentionMarkup('a@x.com', 'A') +
      '</p>'
    expect(extractMentionIds(html)).toEqual(['a@x.com', 'b@x.com'])
  })

  it('ignores non-mention spans and empty input', () => {
    expect(extractMentionIds('<span data-id="z@x.com">z</span>')).toEqual([])
    expect(extractMentionIds('')).toEqual([])
  })
})

describe('html helpers', () => {
  it('escapes html', () => {
    expect(escapeHtml('<a href="x">&\'</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;')
  })

  it('converts plain text to paragraphs', () => {
    expect(textToHtml('one\ntwo\n\nthree <b>')).toBe('<p>one<br>two</p><p>three &lt;b&gt;</p>')
  })
})
