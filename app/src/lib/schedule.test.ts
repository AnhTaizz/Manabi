import { describe, expect, it } from 'vitest'
import {
  assumedReview,
  dayOf,
  isDue,
  lateness,
  nextReview,
  parseReview,
  type AnswerKind,
  type Review,
} from './schedule'

/** Local time, like the clock on the wall. */
const at = (date: string, time = '12:00') => new Date(`${date}T${time}:00`).getTime()
const day = (date: string) => dayOf(at(date))
const answer = (
  prev: Review | undefined,
  date: string,
  correct = true,
  kind: AnswerKind = 'recall',
) => nextReview(prev, correct, kind, at(date))

describe('dayOf', () => {
  it('changes at local midnight, not after 24 hours', () => {
    expect(dayOf(at('2026-03-02', '00:01')) - dayOf(at('2026-03-01', '23:59'))).toBe(1)
    expect(dayOf(at('2026-03-01', '23:59'))).toBe(dayOf(at('2026-03-01', '00:01')))
  })

  it('counts whole days across months and leap years', () => {
    expect(day('2026-03-01') - day('2026-02-28')).toBe(1)
    expect(day('2028-03-01') - day('2028-02-28')).toBe(2)
    expect(day('2027-01-01') - day('2026-12-31')).toBe(1)
  })
})

describe('nextReview', () => {
  it('follows the calendar worked out by hand when every review is on time', () => {
    const dates = [
      ['2026-01-01', '2026-01-02'],
      ['2026-01-02', '2026-01-05'],
      ['2026-01-05', '2026-01-12'],
      ['2026-01-12', '2026-01-26'],
      ['2026-01-26', '2026-02-25'],
      ['2026-02-25', '2026-04-26'],
      ['2026-04-26', '2026-08-24'],
      ['2026-08-24', '2026-12-22'],
    ]
    let review: Review | undefined
    for (const [today, due] of dates) {
      review = answer(review, today)
      expect(review.due, today).toBe(day(due))
      expect(isDue(review, day(due) - 1)).toBe(false)
      expect(isDue(review, day(due))).toBe(true)
    }
  })

  it('moves one step at most in a day, however often it is answered', () => {
    let review = answer(undefined, '2026-01-01')
    for (let i = 0; i < 5; i++) review = answer(review, '2026-01-01')
    expect(review.due).toBe(day('2026-01-02'))
    for (let i = 0; i < 5; i++) review = answer(review, '2026-01-02')
    expect(review.due).toBe(day('2026-01-05'))
  })

  it('leaves the date alone when practised early', () => {
    const review = answer(answer(undefined, '2026-01-01'), '2026-01-02')
    expect(answer(review, '2026-01-04').due).toBe(day('2026-01-05'))
  })

  it('waits at least as long as a break that was survived', () => {
    const review = answer(answer(undefined, '2026-01-01'), '2026-01-02')
    expect(answer(review, '2026-01-12').due).toBe(day('2026-01-26'))
    // A break longer than every interval ends at the longest one.
    expect(answer(review, '2026-12-31').due).toBe(day('2027-04-30'))
  })

  it('does not take days it was practised early for a break', () => {
    let review = answer(answer(undefined, '2026-01-01'), '2026-01-02')
    review = answer(review, '2026-01-10', true, 'recognition')
    expect(answer(review, '2026-01-12').due).toBe(day('2026-01-19'))
  })

  it('starts again after a miss, and a right answer that day does not undo it', () => {
    const far: Review = { step: 5, due: day('2026-03-01'), last: day('2026-01-01') }
    const missed = answer(far, '2026-03-01', false)
    expect(missed).toMatchObject({ step: 0, due: day('2026-03-02') })
    expect(answer(missed, '2026-03-01')).toMatchObject({ step: 0, due: day('2026-03-02') })
    expect(answer(missed, '2026-03-02').due).toBe(day('2026-03-05'))
    // Also when it was not due yet.
    expect(answer(far, '2026-02-01', false).due).toBe(day('2026-02-02'))
  })

  it('schedules the first answer for tomorrow, whatever kind it was', () => {
    for (const kind of ['recall', 'recognition', 'play'] as const) {
      expect(answer(undefined, '2026-01-31', true, kind).due).toBe(day('2026-02-01'))
      expect(answer(undefined, '2026-01-31', false, kind).due).toBe(day('2026-02-01'))
    }
  })

  it('keeps a card due when the answer was only recognised', () => {
    const review = answer(undefined, '2026-01-01')
    const picked = answer(review, '2026-01-02', true, 'recognition')
    expect(isDue(picked, day('2026-01-02'))).toBe(true)
    expect(answer(picked, '2026-01-02').due).toBe(day('2026-01-05'))
    expect(answer({ ...review, step: 3 }, '2026-01-02', false, 'recognition').step).toBe(0)
  })

  it('ignores games once there is a schedule', () => {
    const review = answer(undefined, '2026-01-01')
    expect(answer(review, '2026-01-02', false, 'play')).toBe(review)
    expect(answer(review, '2026-01-02', true, 'play')).toBe(review)
  })

  it('gets out of a schedule made while the clock was years ahead', () => {
    const wrong: Review = { step: 2, due: day('2036-01-08'), last: day('2036-01-01') }
    expect(isDue(wrong, day('2026-01-01'))).toBe(true)
    expect(answer(wrong, '2026-01-01').due).toBe(day('2026-01-15'))
  })

  it('stays put when the clock goes back a day', () => {
    const review = answer(answer(undefined, '2026-01-01'), '2026-01-02')
    expect(isDue(review, day('2026-01-01'))).toBe(false)
    expect(answer(review, '2026-01-01').due).toBe(day('2026-01-05'))
  })

  it('logs the first recall of each day and keeps the log short', () => {
    let review = answer(undefined, '2026-01-01', true, 'recognition')
    expect(review.log).toBeUndefined()
    review = answer(review, '2026-01-02', false)
    review = answer(review, '2026-01-02', true)
    review = answer(review, '2026-01-03', true)
    expect(review.log).toEqual([
      [day('2026-01-02'), 0],
      [day('2026-01-03'), 1],
    ])
    const start = at('2026-02-01')
    for (let i = 0; i < 100; i++) review = nextReview(review, true, 'recall', start + i * 86_400_000)
    expect(review.log).toHaveLength(60)
  })
})

describe('assumedReview', () => {
  it('counts from the last answer', () => {
    expect(assumedReview(at('2026-01-01'), 2)).toEqual({
      step: 2,
      last: day('2026-01-01'),
      due: day('2026-01-08'),
    })
    expect(assumedReview(0, 2)).toBeUndefined()
  })
})

describe('lateness', () => {
  it('weighs the delay against the interval', () => {
    const today = day('2026-06-10')
    const short: Review = { step: 0, due: today - 3, last: today - 4 }
    const long: Review = { step: 5, due: today - 10, last: today - 70 }
    expect(lateness(short, today)).toBeGreaterThan(lateness(long, today))
  })
})

describe('parseReview', () => {
  it('keeps a sound schedule and drops log entries that are not', () => {
    const review = { step: 1, due: 20500, last: 20497, log: [[20497, 1], ['x', 1], [20498, 2], null] }
    expect(parseReview(review)).toEqual({ step: 1, due: 20500, last: 20497, log: [[20497, 1]] })
  })

  it.each([
    null,
    'soon',
    {},
    { step: 7, due: 1, last: 1 },
    { step: -1, due: 1, last: 1 },
    { step: 1.5, due: 1, last: 1 },
    { step: 1, due: Infinity, last: 1 },
    { step: 1, due: '20500', last: 1 },
  ])('refuses %j', (raw) => {
    expect(parseReview(raw)).toBeUndefined()
  })
})
