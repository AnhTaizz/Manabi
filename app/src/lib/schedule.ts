/** Days until the next review, one step further each time the answer is recalled when due. */
export const INTERVALS = [1, 3, 7, 14, 30, 60, 120]
const LAST_STEP = INTERVALS.length - 1
const LOG_LENGTH = 60

/** When something comes back for review. Every date is a local calendar day, see `dayOf`. */
export interface Review {
  /** Index into `INTERVALS` of the wait that ends on `due`. */
  step: number
  due: number
  /** The last day it was answered, whether or not that moved the schedule. */
  last: number
  /** The first recall of each day, oldest first: the day, and 1 if it was right. */
  log?: [day: number, correct: 0 | 1][]
}

/**
 * How an answer was reached. Only `recall`, bringing it back from memory, shows
 * that it can wait longer. `recognition` is picking it from what is on screen.
 * `play` can go wrong for slow typing or a spelling slip, so it never moves a
 * schedule that already exists.
 */
export type AnswerKind = 'recall' | 'recognition' | 'play'

/** Days since 1970 on the clock of this device, so a day ends at local midnight. */
export function dayOf(at: number): number {
  const date = new Date(at)
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000)
}

/** The first interval at least as long as a wait that was already survived. */
function stepCovering(days: number): number {
  const step = INTERVALS.findIndex((interval) => interval >= days)
  return step === -1 ? LAST_STEP : step
}

export function isDue(review: Review, today: number): boolean {
  // Answered in the future: the clock was wrong then, and so is the due date.
  return today >= review.due || review.last > today + 1
}

export function nextReview(
  prev: Review | undefined,
  correct: boolean,
  kind: AnswerKind,
  now = Date.now(),
): Review {
  const today = dayOf(now)
  if (prev && kind === 'play') return prev

  const log = prev?.log ?? []
  const logged = kind === 'recall' && log.at(-1)?.[0] !== today
  const entry: [number, 0 | 1] = [today, correct ? 1 : 0]
  const next = {
    last: today,
    ...(log.length > 0 || logged
      ? { log: logged ? [...log, entry].slice(-LOG_LENGTH) : log }
      : {}),
  }

  if (!prev || !correct) return { ...next, step: 0, due: today + INTERVALS[0] }
  if (kind !== 'recall' || !isDue(prev, today)) {
    return { ...next, step: prev.step, due: prev.due }
  }
  const step = Math.min(LAST_STEP, Math.max(prev.step + 1, stepCovering(today - prev.last)))
  return { ...next, step, due: today + INTERVALS[step] }
}

/** The schedule for something studied before there were any, from when it was last answered. */
export function assumedReview(lastAnswered: number, step: number): Review | undefined {
  if (lastAnswered <= 0) return undefined
  const kept = Math.min(LAST_STEP, Math.max(0, step))
  const last = dayOf(lastAnswered)
  return { step: kept, last, due: last + INTERVALS[kept] }
}

/** How late it is for its interval: three days matter more after one day than after sixty. */
export function lateness(review: Review, today: number): number {
  return (today - review.due) / INTERVALS[review.step]
}

const isDay = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0

/** A schedule read from a backup, or nothing when it makes no sense. */
export function parseReview(raw: unknown): Review | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const { step, due, last, log } = raw as Record<string, unknown>
  if (!isDay(step) || step > LAST_STEP || !isDay(due) || !isDay(last)) return undefined
  const entries = (Array.isArray(log) ? log : []).filter(
    (entry): entry is [number, 0 | 1] =>
      Array.isArray(entry) && entry.length === 2 && isDay(entry[0]) && [0, 1].includes(entry[1]),
  )
  return { step, due, last, ...(entries.length > 0 ? { log: entries.slice(-LOG_LENGTH) } : {}) }
}
