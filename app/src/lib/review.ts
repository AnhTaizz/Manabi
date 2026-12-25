import type { QuestionGrade, QuestionProgress } from './questionSchema'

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
