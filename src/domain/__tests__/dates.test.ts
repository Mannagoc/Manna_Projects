import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  WEEK_STARTS_ON,
  addBusinessDays,
  addDays,
  businessDays,
  compareDates,
  dateOnly,
  diffDays,
  eachDay,
  endOfMonth,
  endOfWeek,
  formatDate,
  formatDateSmart,
  formatDateTime,
  formatLongDate,
  isDateString,
  isDateTimeString,
  isPast,
  isSameDay,
  isToday,
  isWeekend,
  isWithinNextDays,
  maxDate,
  minDate,
  nowDateTime,
  parseDate,
  parseDateTime,
  parseLooseDate,
  parseLooseDateTime,
  relativeLabel,
  startOfMonth,
  startOfWeek,
  timePart,
  toDateString,
  toDateTimeString,
  toDatetime,
  today,
  weekdayLabel,
} from '@/domain/dates'
import { TODAY, TOMORROW, YESTERDAY } from '@/test/fixtures'

describe('dates: parse / format round trips', () => {
  it('round-trips a Date string (YYYY-MM-DD) through parseDate → toDateString', () => {
    const d = parseDate('2026-10-24')
    expect(d).not.toBeNull()
    expect(toDateString(d!)).toBe('2026-10-24')
  })

  it('parses a Date string as LOCAL midnight (never UTC)', () => {
    const d = parseDate('2026-10-24')!
    expect(d.getFullYear()).toBe(2026)
    expect(d.getMonth()).toBe(9)
    expect(d.getDate()).toBe(24)
    expect(d.getHours()).toBe(0)
    expect(d.getMinutes()).toBe(0)
  })

  it('round-trips a Datetime string (YYYY-MM-DD HH:mm:ss) through parseDateTime → toDateTimeString', () => {
    expect(toDateTimeString(parseDateTime('2026-10-24 14:30:05')!)).toBe('2026-10-24 14:30:05')
    expect(toDateTimeString(parseDateTime('2026-10-24 00:00:00')!)).toBe('2026-10-24 00:00:00')
  })

  it('parseDateTime of a date-only string is midnight; parseDate of a datetime drops the time', () => {
    expect(toDateTimeString(parseDateTime('2026-10-24')!)).toBe('2026-10-24 00:00:00')
    expect(toDateString(parseDate('2026-10-24 23:59:59')!)).toBe('2026-10-24')
    expect(parseDate('2026-10-24 23:59:59')!.getHours()).toBe(0)
  })

  it('accepts the ISO "T" separator, missing seconds and fractional seconds', () => {
    expect(toDateTimeString(parseDateTime('2026-10-24T14:30:00')!)).toBe('2026-10-24 14:30:00')
    expect(toDateTimeString(parseDateTime('2026-10-24 14:30')!)).toBe('2026-10-24 14:30:00')
    expect(toDateTimeString(parseDateTime('2026-10-24 14:30:05.123456')!)).toBe('2026-10-24 14:30:05')
  })

  it('trims surrounding whitespace', () => {
    expect(toDateString(parseDate('  2026-10-24 ')!)).toBe('2026-10-24')
  })

  it('returns null for empty, null, undefined, garbage and impossible dates', () => {
    expect(parseDate('')).toBeNull()
    expect(parseDate(null)).toBeNull()
    expect(parseDate(undefined)).toBeNull()
    expect(parseDate('not a date')).toBeNull()
    expect(parseDate('2026-02-30')).toBeNull()
    expect(parseDate('2026-13-01')).toBeNull()
    expect(parseDateTime('2026-02-30 10:00:00')).toBeNull()
  })

  it('parses ERPNext display formats (dd-mm-yyyy, with or without time) and other loose forms', () => {
    expect(parseLooseDate('24-10-2026')).toBe('2026-10-24')
    expect(parseLooseDate('24-10-2026 00:00:00')).toBe('2026-10-24')
    expect(parseLooseDate('24/10/2026')).toBe('2026-10-24')
    expect(parseLooseDate('24 Oct 2026')).toBe('2026-10-24')
    expect(parseLooseDate('24 Oct 2026 14:30')).toBe('2026-10-24')
    expect(parseLooseDate('Oct 24, 2026')).toBe('2026-10-24')
    expect(parseLooseDate('2026-10-24 14:30:00')).toBe('2026-10-24')
    expect(parseLooseDate('nonsense')).toBeNull()
    expect(parseLooseDate(null)).toBeNull()
  })

  it('normalises loose input to a full Datetime with parseLooseDateTime', () => {
    expect(parseLooseDateTime('24-10-2026 14:30:00')).toBe('2026-10-24 14:30:00')
    expect(parseLooseDateTime('2026-10-24')).toBe('2026-10-24 00:00:00')
    expect(parseLooseDateTime('2026-10-24 14:30:00')).toBe('2026-10-24 14:30:00')
    expect(parseLooseDateTime('')).toBeNull()
    expect(parseLooseDateTime('???')).toBeNull()
  })
})

describe('dates: dateOnly / timePart / toDatetime', () => {
  it('dateOnly extracts the YYYY-MM-DD part of Date and Datetime strings', () => {
    expect(dateOnly('2026-10-24')).toBe('2026-10-24')
    expect(dateOnly('2026-10-24 14:30:00')).toBe('2026-10-24')
    expect(dateOnly('2026-10-24T14:30:00')).toBe('2026-10-24')
    expect(dateOnly(' 2026-10-24 ')).toBe('2026-10-24')
  })

  it('dateOnly falls back to the loose parser and returns null when empty/invalid', () => {
    expect(dateOnly('24-10-2026')).toBe('2026-10-24')
    expect(dateOnly('')).toBeNull()
    expect(dateOnly(null)).toBeNull()
    expect(dateOnly(undefined)).toBeNull()
    expect(dateOnly('garbage')).toBeNull()
  })

  it('timePart returns HH:mm, or null for midnight / date-only / empty', () => {
    expect(timePart('2026-10-24 14:30:00')).toBe('14:30')
    expect(timePart('2026-10-24 09:05:59')).toBe('09:05')
    expect(timePart('2026-10-24 00:00:00')).toBeNull()
    expect(timePart('2026-10-24')).toBeNull()
    expect(timePart(null)).toBeNull()
  })

  it('toDatetime builds a Datetime from a date and an optional HH:mm time', () => {
    expect(toDatetime('2026-10-24')).toBe('2026-10-24 00:00:00')
    expect(toDatetime('2026-10-24', '17:00')).toBe('2026-10-24 17:00:00')
    expect(toDatetime('2026-10-24', '9:05')).toBe('2026-10-24 09:05:00')
    expect(toDatetime('2026-10-24', '9:05:30')).toBe('2026-10-24 09:05:30')
    expect(toDatetime('2026-10-24 11:00:00', '17:00')).toBe('2026-10-24 17:00:00')
    expect(toDatetime('2026-10-24', 'noon')).toBe('2026-10-24 00:00:00')
    expect(toDatetime('2026-10-24', null)).toBe('2026-10-24 00:00:00')
    expect(toDatetime('garbage', '10:00')).toBe('garbage')
  })
})

describe('dates: diffDays', () => {
  it('counts calendar days a − b across month and year boundaries', () => {
    expect(diffDays('2026-11-01', '2026-10-30')).toBe(2)
    expect(diffDays('2027-01-01', '2026-12-31')).toBe(1)
    expect(diffDays('2026-03-01', '2026-02-28')).toBe(1) // 2026 is not a leap year
    expect(diffDays('2028-03-01', '2028-02-28')).toBe(2) // 2028 is
    expect(diffDays('2026-10-14', '2026-09-14')).toBe(30)
  })

  it('is signed and 0 for the same day', () => {
    expect(diffDays('2026-10-10', '2026-10-14')).toBe(-4)
    expect(diffDays('2026-10-14', '2026-10-14')).toBe(0)
  })

  it('ignores the time component of Datetime inputs', () => {
    expect(diffDays('2026-10-15 00:30:00', '2026-10-14 23:30:00')).toBe(1)
    expect(diffDays('2026-10-14 23:59:59', '2026-10-14 00:00:00')).toBe(0)
  })

  it('returns 0 when either side is missing or invalid', () => {
    expect(diffDays(null, '2026-10-14')).toBe(0)
    expect(diffDays('2026-10-14', undefined)).toBe(0)
    expect(diffDays('', '')).toBe(0)
    expect(diffDays('bad', '2026-10-14')).toBe(0)
  })
})

describe('dates: businessDays (weekends excluded)', () => {
  it('Fri → Mon is one business day', () => {
    expect(businessDays('2026-10-19', '2026-10-16')).toBe(1)
  })

  it('Fri → next Fri is five, Fri → Mon after next is six', () => {
    expect(businessDays('2026-10-23', '2026-10-16')).toBe(5)
    expect(businessDays('2026-10-26', '2026-10-16')).toBe(6)
  })

  it('Mon → Fri of the same week is four (no weekend in between)', () => {
    expect(businessDays('2026-10-16', '2026-10-12')).toBe(4)
    expect(diffDays('2026-10-16', '2026-10-12')).toBe(4)
  })

  it('keeps the sign convention of diffDays and is 0 for the same day / missing input', () => {
    expect(businessDays('2026-10-16', '2026-10-19')).toBe(-1)
    expect(businessDays('2026-10-14', '2026-10-14')).toBe(0)
    expect(businessDays(null, '2026-10-14')).toBe(0)
  })

  it('is never larger than the calendar-day difference', () => {
    for (let n = 0; n < 30; n++) {
      const later = addDays('2026-10-01', n)
      expect(businessDays(later, '2026-10-01')).toBeLessThanOrEqual(diffDays(later, '2026-10-01'))
    }
  })
})

describe('dates: addDays / addBusinessDays', () => {
  it('adds calendar days across month and year ends', () => {
    expect(addDays('2026-10-30', 2)).toBe('2026-11-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2026-10-14', 0)).toBe('2026-10-14')
  })

  it('keeps the time component of a Datetime string', () => {
    expect(addDays('2026-10-30 14:30:00', 2)).toBe('2026-11-01 14:30:00')
  })

  it('returns the input unchanged when it cannot be parsed', () => {
    expect(addDays('garbage', 3)).toBe('garbage')
  })

  it('addBusinessDays skips weekends', () => {
    expect(addBusinessDays('2026-10-16', 1)).toBe('2026-10-19') // Fri + 1 → Mon
    expect(addBusinessDays('2026-10-12', 5)).toBe('2026-10-19') // Mon + 5 → next Mon
    expect(addBusinessDays('garbage', 1)).toBe('garbage')
  })
})

describe('dates: relative labels', () => {
  it('Today / Tomorrow / Yesterday', () => {
    expect(relativeLabel(TODAY, TODAY)).toBe('Today')
    expect(relativeLabel(TOMORROW, TODAY)).toBe('Tomorrow')
    expect(relativeLabel(YESTERDAY, TODAY)).toBe('Yesterday')
  })

  it('"in Nd" for the future, "Nd overdue" for the past', () => {
    expect(relativeLabel(addDays(TODAY, 2), TODAY)).toBe('in 2d')
    expect(relativeLabel(addDays(TODAY, 30), TODAY)).toBe('in 30d')
    expect(relativeLabel(addDays(TODAY, -2), TODAY)).toBe('2d overdue')
    expect(relativeLabel(addDays(TODAY, -45), TODAY)).toBe('45d overdue')
  })

  it('uses only the date part of a Datetime and returns "" without a date', () => {
    expect(relativeLabel(`${TODAY} 17:00:00`, TODAY)).toBe('Today')
    expect(relativeLabel(null, TODAY)).toBe('')
    expect(relativeLabel('', TODAY)).toBe('')
  })
})

describe('dates: weeks and months', () => {
  it('weeks start on Monday by default (Indian business practice)', () => {
    expect(WEEK_STARTS_ON).toBe(1)
    expect(startOfWeek(TODAY)).toBe('2026-10-12')
    expect(endOfWeek(TODAY)).toBe('2026-10-18')
    expect(startOfWeek('2026-10-12')).toBe('2026-10-12') // Monday is its own start
    expect(startOfWeek('2026-10-18')).toBe('2026-10-12') // Sunday belongs to the week that began Monday
    expect(endOfWeek('2026-10-12')).toBe('2026-10-18')
  })

  it('supports a Sunday week start through the weekStartsOn argument', () => {
    expect(startOfWeek(TODAY, 0)).toBe('2026-10-11')
    expect(endOfWeek(TODAY, 0)).toBe('2026-10-17')
    expect(startOfWeek('2026-10-18', 0)).toBe('2026-10-18')
  })

  it('startOfMonth / endOfMonth handle February and leap years', () => {
    expect(startOfMonth('2026-02-15')).toBe('2026-02-01')
    expect(endOfMonth('2026-02-15')).toBe('2026-02-28')
    expect(endOfMonth('2028-02-15')).toBe('2028-02-29')
    expect(endOfMonth('2026-10-14 15:00:00')).toBe('2026-10-31')
  })

  it('isWeekend', () => {
    expect(isWeekend('2026-10-17')).toBe(true) // Saturday
    expect(isWeekend('2026-10-18')).toBe(true) // Sunday
    expect(isWeekend(TODAY)).toBe(false)
    expect(isWeekend(null)).toBe(false)
  })

  it('weekdayLabel', () => {
    expect(weekdayLabel(TODAY)).toBe('Wed')
    expect(weekdayLabel('2026-10-19')).toBe('Mon')
    expect(weekdayLabel(null)).toBe('')
  })
})

describe('dates: predicates against a fixed today', () => {
  it('isToday / isPast / isWithinNextDays', () => {
    expect(isToday(TODAY, TODAY)).toBe(true)
    expect(isToday(`${TODAY} 23:00:00`, TODAY)).toBe(true)
    expect(isToday(TOMORROW, TODAY)).toBe(false)
    expect(isToday(null, TODAY)).toBe(false)

    expect(isPast(YESTERDAY, TODAY)).toBe(true)
    expect(isPast(TODAY, TODAY)).toBe(false)
    expect(isPast(TOMORROW, TODAY)).toBe(false)
    expect(isPast(null, TODAY)).toBe(false)

    expect(isWithinNextDays(TODAY, 7, TODAY)).toBe(true)
    expect(isWithinNextDays(addDays(TODAY, 7), 7, TODAY)).toBe(true)
    expect(isWithinNextDays(addDays(TODAY, 8), 7, TODAY)).toBe(false)
    expect(isWithinNextDays(YESTERDAY, 7, TODAY)).toBe(false)
    expect(isWithinNextDays(null, 7, TODAY)).toBe(false)
  })

  it('isSameDay compares the date parts only', () => {
    expect(isSameDay('2026-10-14 09:00:00', '2026-10-14')).toBe(true)
    expect(isSameDay('2026-10-14', '2026-10-15')).toBe(false)
    expect(isSameDay(null, null)).toBe(false)
    expect(isSameDay('2026-10-14', null)).toBe(false)
  })
})

describe('dates: ranges, comparison, min/max', () => {
  it('eachDay is inclusive and crosses month boundaries', () => {
    expect(eachDay('2026-10-30', '2026-11-02')).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02'])
    expect(eachDay('2026-10-14', '2026-10-14')).toEqual(['2026-10-14'])
  })

  it('eachDay is empty when from > to or the input is invalid', () => {
    expect(eachDay('2026-10-15', '2026-10-14')).toEqual([])
    expect(eachDay('bad', '2026-10-14')).toEqual([])
  })

  it('compareDates sorts ISO strings and puts nulls last', () => {
    expect(compareDates('2026-10-01', '2026-10-02')).toBeLessThan(0)
    expect(compareDates('2026-10-02', '2026-10-01')).toBeGreaterThan(0)
    expect(compareDates('2026-10-01', '2026-10-01')).toBe(0)
    expect(compareDates(null, '2026-10-01')).toBeGreaterThan(0)
    expect(compareDates('2026-10-01', null)).toBeLessThan(0)
    expect(compareDates(null, undefined)).toBe(0)
    const sorted = ['2026-10-05', null, '2026-10-01', undefined, '2026-10-03'].sort(compareDates)
    expect(sorted).toEqual(['2026-10-01', '2026-10-03', '2026-10-05', null, undefined])
  })

  it('minDate / maxDate ignore nulls and compare on the date part', () => {
    expect(minDate('2026-10-05', null, '2026-10-01 18:00:00', undefined)).toBe('2026-10-01')
    expect(maxDate('2026-10-05', null, '2026-10-09 06:00:00', '')).toBe('2026-10-09')
    expect(minDate(null, undefined)).toBeNull()
    expect(maxDate()).toBeNull()
  })
})

describe('dates: display formatting', () => {
  it('formatDate / formatLongDate / formatDateTime', () => {
    expect(formatDate('2026-10-24')).toBe('24 Oct')
    expect(formatDate('2026-10-24 10:00:00', 'yyyy/MM/dd')).toBe('2026/10/24')
    expect(formatDate(null)).toBe('')
    expect(formatDate('nope')).toBe('')
    expect(formatLongDate('2026-10-24')).toBe('24 Oct 2026')
    expect(formatLongDate('2026-10-24 14:30:00')).toBe('24 Oct 2026')
    expect(formatDateTime('2026-10-24 14:30:00')).toBe('24 Oct, 14:30')
    expect(formatDateTime('2026-10-24')).toBe('24 Oct, 00:00')
    expect(formatDateTime(null)).toBe('')
  })

  it('formatDateSmart omits the year within the current year and appends a non-midnight time', () => {
    expect(formatDateSmart('2026-10-24', TODAY)).toBe('24 Oct')
    expect(formatDateSmart('2025-10-24', TODAY)).toBe('24 Oct 2025')
    expect(formatDateSmart('2026-10-24 14:30:00', TODAY)).toBe('24 Oct, 14:30')
    expect(formatDateSmart('2026-10-24 00:00:00', TODAY)).toBe('24 Oct')
    expect(formatDateSmart('2026-10-24 14:30:00', TODAY, false)).toBe('24 Oct')
    expect(formatDateSmart(null, TODAY)).toBe('')
  })

  it('isDateString / isDateTimeString type guards', () => {
    expect(isDateString('2026-10-24')).toBe(true)
    expect(isDateString(' 2026-10-24 ')).toBe(true)
    expect(isDateString('2026-10-24 10:00:00')).toBe(false)
    expect(isDateString(20261024)).toBe(false)
    expect(isDateTimeString('2026-10-24 10:00:00')).toBe(true)
    expect(isDateTimeString('2026-10-24T10:00')).toBe(true)
    expect(isDateTimeString('2026-10-24')).toBe(false)
    expect(isDateTimeString(null)).toBe(false)
  })
})

describe('dates: clock helpers', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('today() and nowDateTime() read the local clock', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 9, 14, 10, 30, 15))
    expect(today()).toBe('2026-10-14')
    expect(nowDateTime()).toBe('2026-10-14 10:30:15')
  })

  it('helpers default their today argument to the clock', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 9, 14, 23, 59, 0))
    expect(relativeLabel('2026-10-15')).toBe('Tomorrow')
    expect(isToday('2026-10-14')).toBe(true)
    expect(startOfWeek(null)).toBe('2026-10-12')
  })
})
