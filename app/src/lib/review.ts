import type { QuestionGrade, QuestionProgress } from './questionSchema'
import { assumedReview, dayOf, isDue, nextReview, type Review } from './schedule'

/** A question answered wrong leaves the review list after this many right answers in a row. */
export const REVIEW_STREAK = 2

/**
 * Progress saved before streaks existed has none. Its last answer still counts
 * as one, so an old question already answered right is not pulled back in.
 */
export function nextStreak(
  prev: Pick<QuestionProgress, 'status' | 'correctStreak'> | undefined,
  grade: QuestionGrade,
): number | undefined {
  if (grade === 'unanswered') return prev?.correctStreak
  if (grade === 'wrong') return 0
  return (prev?.correctStreak ?? (prev?.status === 'correct' ? 1 : 0)) + 1
}

export function needsReview(progress: QuestionProgress | undefined): boolean {
  if (!progress) return false
  if (progress.status === 'wrong') return true
  return (
    progress.status === 'correct' &&
    progress.incorrectCount > 0 &&
    progress.correctStreak !== undefined &&
    progress.correctStreak < REVIEW_STREAK
  )
}

/** When a question comes back, worked out from its streak if it was answered before there were schedules. */
export function questionReview(progress: QuestionProgress | undefined): Review | undefined {
  if (!progress || progress.attempts === 0) return undefined
  const streak = progress.correctStreak ?? (progress.status === 'correct' ? 1 : 0)
  return progress.review ?? assumedReview(progress.lastAnsweredAt, streak - 1)
}

/**
 * Picking an option moves the schedule here, unlike for cards: a question with
 * fixed options cannot be asked any other way.
 */
export function nextQuestionReview(
  prev: QuestionProgress | undefined,
  grade: QuestionGrade,
  now: number,
): Review | undefined {
  const review = questionReview(prev)
  return grade === 'unanswered' ? review : nextReview(review, grade === 'correct', 'recall', now)
}

export function isQuestionDue(progress: QuestionProgress | undefined, now = Date.now()): boolean {
  const review = questionReview(progress)
  return review !== undefined && isDue(review, dayOf(now))
}
