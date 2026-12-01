import { describe, expect, it } from 'vitest'
import {
  COMPLETION_PREFIX,
  DUE_MOVED_PREFIX,
  DUE_REMOVED_PREFIX,
  MEETING_NOTE_PREFIX,
  classifyComment,
  commentDate,
  completionComment,
  dueMovedComment,
  extractMentions,
  isCompletionComment,
  isDueMovedComment,
  isMeetingNoteComment,
  meetingNoteComment,
  mentionHtml,
  parseCompletionComment,
  parseDueMovedComment,
  parseMeetingNoteComment,
  textToHtml,
  userRefHtml,
} from '@/domain/comments'
import { FULL_NAMES, USERS, makeComment } from '@/test/fixtures'

const arun = { name: USERS.arun, full_name: FULL_NAMES[USERS.arun]! }
const priya = { name: USERS.priya, full_name: FULL_NAMES[USERS.priya]! }
const pm = { name: USERS.pm, full_name: FULL_NAMES[USERS.pm]! }

describe('comments: mention markup', () => {
  it('mentionHtml produces the Frappe mention span and extractMentions reads it back', () => {
    const html = mentionHtml(arun)
    expect(html).toBe(`<span class="mention" data-id="${USERS.arun}">@Arun Krishnan</span>`)
    expect(extractMentions(`<p>hi ${html} and ${mentionHtml(priya)}</p>`)).toEqual([USERS.arun, USERS.priya])
  })

  it('extractMentions de-duplicates, tolerates attribute order and decodes entities', () => {
    const html = `<span data-id="a&amp;b@x.com" class="mention">@AB</span><span class="mention" data-id="a&amp;b@x.com">@AB</span>`
    expect(extractMentions(html)).toEqual(['a&b@x.com'])
    expect(extractMentions(null)).toEqual([])
    expect(extractMentions('<span class="user-ref" data-user="x@y">X</span>')).toEqual([])
  })

  it('userRefHtml is NOT a mention (no notification) and escapes its content', () => {
    const html = userRefHtml({ name: 'a"b@x.com', full_name: 'O<Neil>' })
    expect(html).toBe('<span class="user-ref" data-user="a&quot;b@x.com">O&lt;Neil&gt;</span>')
    expect(extractMentions(html)).toEqual([])
  })

  it('commentDate writes d MMM yyyy, appends the time only when not midnight, "none" when empty', () => {
    expect(commentDate('2026-10-18')).toBe('18 Oct 2026')
    expect(commentDate('2026-10-18 00:00:00')).toBe('18 Oct 2026')
    expect(commentDate('2026-10-18 17:00:00')).toBe('18 Oct 2026 17:00')
    expect(commentDate(null)).toBe('none')
    expect(commentDate('garbage')).toBe('none')
  })
})

describe('comments: completion comment round trip', () => {
  it('formats "✅ Completed by <names> on <date> — N days late" with mentions', () => {
    const html = completionComment([arun, priya], '2026-10-14', 3)
    expect(html).toBe(
      `<p>${COMPLETION_PREFIX} ${mentionHtml(arun)}, ${mentionHtml(priya)} on 14 Oct 2026 — 3 days late</p>`,
    )
    expect(isCompletionComment({ content: html })).toBe(true)
    expect(classifyComment(makeComment('T', html))).toBe('completion')
  })

  it('parses users (from mentions), names, date and lateness back', () => {
    const info = parseCompletionComment({ content: completionComment([arun, priya], '2026-10-14', 3) })
    expect(info).toEqual({ users: [USERS.arun, USERS.priya], names: ['Arun Krishnan', 'Priya Nair'], date: '2026-10-14', daysLate: 3 })
  })

  it('round-trips "on time" (0), "1 day late" (singular) and "no due date" (null)', () => {
    expect(parseCompletionComment({ content: completionComment([arun], '2026-10-14', 0) })?.daysLate).toBe(0)
    expect(completionComment([arun], '2026-10-14', 0)).toContain('— on time')
    const one = completionComment([arun], '2026-10-14', 1)
    expect(one).toContain('— 1 day late')
    expect(parseCompletionComment({ content: one })?.daysLate).toBe(1)
    const none = completionComment([arun], '2026-10-14', null)
    expect(none).toContain('— no due date')
    expect(parseCompletionComment({ content: none })?.daysLate).toBeNull()
  })

  it('writes "unknown" without people and parses to empty users/names', () => {
    const html = completionComment([], '2026-10-14', 0)
    expect(html).toContain('Completed by unknown on')
    const info = parseCompletionComment({ content: html })
    expect(info?.users).toEqual([])
    expect(info?.names).toEqual([])
    expect(info?.date).toBe('2026-10-14')
  })

  it('still parses a comment written by hand with a plain hyphen and plain names', () => {
    const info = parseCompletionComment({ content: '<p>✅ Completed by Arun Krishnan and Priya Nair on 14 Oct 2026 - 2 days late</p>' })
    expect(info?.names).toEqual(['Arun Krishnan', 'Priya Nair'])
    expect(info?.users).toEqual([])
    expect(info?.daysLate).toBe(2)
  })

  it('rejects unrelated comments', () => {
    expect(parseCompletionComment({ content: '<p>Looks completed to me</p>' })).toBeNull()
    expect(isCompletionComment({ content: '<p>Looks completed to me</p>' })).toBe(false)
  })
})

describe('comments: due-date-moved comment round trip', () => {
  it('formats "📅 Due date moved from <old> to <new> (+N days) by <PM> — <reason>"', () => {
    const html = dueMovedComment('2026-10-10 00:00:00', '2026-10-14 00:00:00', pm, 'Supplier delay')
    expect(html).toBe(`<p>${DUE_MOVED_PREFIX} from 10 Oct 2026 to 14 Oct 2026 (+4 days) by ${userRefHtml(pm)} — Supplier delay</p>`)
    expect(isDueMovedComment({ content: html })).toBe(true)
    expect(classifyComment(makeComment('T', html))).toBe('due_moved')
    expect(extractMentions(html)).toEqual([]) // a user-ref, not a mention: no notification
  })

  it('parses from/to/days/by (user id from the user-ref span) and reason', () => {
    const info = parseDueMovedComment({ content: dueMovedComment('2026-10-10 00:00:00', '2026-10-14 00:00:00', pm, 'Supplier delay') })
    expect(info).toEqual({ from: '2026-10-10', to: '2026-10-14', days: 4, by: USERS.pm, reason: 'Supplier delay' })
  })

  it('round-trips a move to an earlier date (negative delta), singular "day" and no reason', () => {
    const html = dueMovedComment('2026-10-14', '2026-10-13', pm)
    expect(html).toContain('(-1 day)')
    expect(html).not.toContain('—')
    const info = parseDueMovedComment({ content: html })
    expect(info).toEqual({ from: '2026-10-14', to: '2026-10-13', days: -1, by: USERS.pm, reason: null })
  })

  it('keeps the time of a due date that carries one and still parses the date part', () => {
    const html = dueMovedComment('2026-10-10 00:00:00', '2026-10-14 17:00:00', pm)
    expect(html).toContain('to 14 Oct 2026 17:00 (+4 days)')
    expect(parseDueMovedComment({ content: html })).toMatchObject({ from: '2026-10-10', to: '2026-10-14', days: 4 })
  })

  it('escapes the reason on the way out and decodes it on the way back (dashes included)', () => {
    const reason = 'Vendor <late> & "wrong size" — re-shipped'
    const html = dueMovedComment('2026-10-10', '2026-10-20', pm, reason)
    expect(html).not.toContain('<late>')
    expect(parseDueMovedComment({ content: html })?.reason).toBe(reason)
  })

  it('treats a blank reason as none', () => {
    const html = dueMovedComment('2026-10-10', '2026-10-20', pm, '   ')
    expect(html).not.toContain('—')
    expect(parseDueMovedComment({ content: html })?.reason).toBeNull()
  })

  it('round-trips the first setting of a date (from none)', () => {
    const html = dueMovedComment(null, '2026-10-14', pm)
    expect(html).toContain('from none to 14 Oct 2026 (+0 days)')
    expect(parseDueMovedComment({ content: html })).toEqual({ from: null, to: '2026-10-14', days: 0, by: USERS.pm, reason: null })
  })

  it('round-trips a removal ("📅 Due date removed (was <old>) by <PM> — <reason>")', () => {
    const html = dueMovedComment('2026-10-14 00:00:00', null, pm, 'Scope dropped')
    expect(html).toBe(`<p>${DUE_REMOVED_PREFIX} (was 14 Oct 2026) by ${userRefHtml(pm)} — Scope dropped</p>`)
    expect(isDueMovedComment({ content: html })).toBe(true)
    expect(classifyComment(makeComment('T', html))).toBe('due_moved')
    expect(parseDueMovedComment({ content: html })).toEqual({ from: '2026-10-14', to: null, days: 0, by: USERS.pm, reason: 'Scope dropped' })
  })

  it('falls back to the written name when no user-ref/mention is present', () => {
    const info = parseDueMovedComment({ content: '<p>📅 Due date moved from 10 Oct 2026 to 14 Oct 2026 (+4 days) by Melvin Mathew — because</p>' })
    expect(info).toEqual({ from: '2026-10-10', to: '2026-10-14', days: 4, by: 'Melvin Mathew', reason: 'because' })
  })

  it('rejects unrelated comments', () => {
    expect(parseDueMovedComment({ content: '<p>Moved the due date, FYI</p>' })).toBeNull()
    expect(isDueMovedComment({ content: '<p>Moved the due date, FYI</p>' })).toBe(false)
  })
})

describe('comments: meeting note round trip', () => {
  it('formats "📋 Daily meeting <date>: <note>" and parses it back', () => {
    const html = meetingNoteComment('2026-10-13', 'Frame 70% welded. Paint booth booked.')
    expect(html).toBe(`<p>${MEETING_NOTE_PREFIX} 13 Oct 2026: Frame 70% welded. Paint booth booked.</p>`)
    expect(isMeetingNoteComment({ content: html })).toBe(true)
    expect(classifyComment(makeComment('T', html))).toBe('meeting_note')
    expect(parseMeetingNoteComment({ content: html })).toEqual({ date: '2026-10-13', note: 'Frame 70% welded. Paint booth booked.' })
  })

  it('strips HTML from the note and returns null for other comments', () => {
    const html = meetingNoteComment('2026-10-13', '<b>Blocked</b> on <i>flanges</i>')
    expect(parseMeetingNoteComment({ content: html })?.note).toBe('Blocked on flanges')
    expect(parseMeetingNoteComment({ content: '<p>Daily meeting was fun</p>' })).toBeNull()
  })
})

describe('comments: classification and plain text', () => {
  it('classifies by prefix and only for comment_type "Comment"', () => {
    expect(classifyComment(makeComment('T', '<p>Plain remark</p>'))).toBe('comment')
    expect(classifyComment(makeComment('T', completionComment([arun], '2026-10-14', 0), { comment_type: 'Info' }))).toBe('comment')
    expect(classifyComment(makeComment('T', `<p>${mentionHtml(arun)} please check</p>`))).toBe('comment')
  })

  it('textToHtml escapes and keeps line breaks', () => {
    expect(textToHtml('a < b\n"c"')).toBe('<p>a &lt; b<br>&quot;c&quot;</p>')
  })
})
