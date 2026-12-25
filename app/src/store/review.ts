import { isComplete } from '../lib/complete'
import { db } from '../lib/db'
import { dayOf, isDue, lateness } from '../lib/schedule'
import { reviewOf } from '../lib/scheduler'
import { shuffle } from '../lib/shuffle'
import type { Progress, StudySet, Term } from '../lib/types'

export interface DueCard {
  set: StudySet
  term: Term
  /** As it was before this review, to replay an answer that was graded wrong. */
  progress: Progress
}

export interface ReviewPlan {
  /** Everything due today from every set, the most overdue for its interval first. */
  due: DueCard[]
  /** How many more come due tomorrow. */
  tomorrow: number
}

/** Cards never studied are left out: they are for learning first, not for review. */
export async function loadReviewPlan(now = Date.now()): Promise<ReviewPlan> {
  const today = dayOf(now)
  const [sets, progress] = await Promise.all([db.sets.toArray(), db.progress.toArray()])
  const bySet = new Map(
    sets.map((set) => [set.id, { set, terms: new Map(set.terms.map((term) => [term.id, term])) }]),
  )
  const due: (DueCard & { late: number })[] = []
  let tomorrow = 0
  for (const row of progress) {
    const found = bySet.get(row.setId)
    const term = found?.terms.get(row.termId)
    const review = reviewOf(row)
    if (!found || !term || !review || !isComplete(term)) continue
    if (isDue(review, today)) {
      due.push({ set: found.set, term, progress: row, late: lateness(review, today) })
    } else if (review.due === today + 1) tomorrow++
  }
  // Shuffled first, so cards that are equally late come from all sets in turn.
  const ordered = shuffle(due).sort((a, b) => b.late - a.late)
  return { due: ordered.map(({ set, term, progress: row }) => ({ set, term, progress: row })), tomorrow }
}
