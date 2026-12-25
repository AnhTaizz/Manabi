import { percentCorrect } from './examEngine'
import {
  isQuestionGradable,
  type Question,
  type QuestionBank,
  type QuestionId,
  type QuestionProgress,
} from './questionSchema'
import { needsReview } from './review'

/** Below this many answers a percentage says more about luck than about the topic. */
export const MIN_ANSWERS_TO_RANK = 5

export interface TopicStats {
  /** Questions that can be graded; the others never reach a session. */
  total: number
  done: number
  review: number
  answers: number
  correctAnswers: number
  /** Share of all answers that were right, or null while there are too few. */
  accuracy: number | null
}

export interface ChapterStats extends TopicStats {
  /** Empty for questions without a chapter. */
  chapter: string
  questionIds: QuestionId[]
  reviewIds: QuestionId[]
}

export interface SubjectStats extends TopicStats {
  /** Empty for banks without a subject. */
  subject: string
  banks: Array<TopicStats & { id: string; title: string }>
}

type ProgressMap = ReadonlyMap<QuestionId, QuestionProgress>

const withAccuracy = (sum: Omit<TopicStats, 'accuracy'>): TopicStats => ({
  ...sum,
  accuracy:
    sum.answers < MIN_ANSWERS_TO_RANK ? null : percentCorrect(sum.correctAnswers, sum.answers),
})

export function summarizeQuestions(questions: readonly Question[], progress: ProgressMap): TopicStats {
  const sum = { total: 0, done: 0, review: 0, answers: 0, correctAnswers: 0 }
  for (const q of questions) {
    if (!isQuestionGradable(q)) continue
    sum.total++
    const p = progress.get(q.id)
    if (!p) continue
    if (p.attempts > 0) sum.done++
    if (needsReview(p)) sum.review++
    sum.answers += p.correctCount + p.incorrectCount
    sum.correctAnswers += p.correctCount
  }
  return withAccuracy(sum)
}

/** Weakest first; topics with too few answers follow in their original order. */
function weakestFirst(a: TopicStats, b: TopicStats): number {
  if (a.accuracy === null || b.accuracy === null) {
    return Number(a.accuracy === null) - Number(b.accuracy === null)
  }
  return a.accuracy - b.accuracy || b.review - a.review
}

/** Gradable questions waiting for review, in their original order. */
export function reviewQuestionIds(
  questions: readonly Question[],
  progress: ProgressMap,
): QuestionId[] {
  return questions
    .filter((q) => isQuestionGradable(q) && needsReview(progress.get(q.id)))
    .map((q) => q.id)
}

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item)
    const group = groups.get(k)
    if (group) group.push(item)
    else groups.set(k, [item])
  }
  return groups
}

export function chapterStats(questions: readonly Question[], progress: ProgressMap): ChapterStats[] {
  return [...groupBy(questions, (q) => q.chapter ?? '')]
    .map(([chapter, group]) => ({
      ...summarizeQuestions(group, progress),
      chapter,
      questionIds: group.filter(isQuestionGradable).map((q) => q.id),
      reviewIds: reviewQuestionIds(group, progress),
    }))
    .filter((c) => c.total > 0)
    .sort(weakestFirst)
}

export function subjectStats(
  banks: readonly QuestionBank[],
  questions: readonly Question[],
  progress: readonly QuestionProgress[],
): SubjectStats[] {
  const questionsOf = groupBy(questions, (q) => q.bankId)
  const progressOf = groupBy(progress, (p) => p.bankId)
  // "SQL" and "sql " are one subject; the first spelling is the one shown.
  const subjects = groupBy(banks, (b) =>
    (b.subject ?? '').trim().normalize('NFC').toLocaleLowerCase('vi'),
  )
  return [...subjects.values()]
    .map((group) => {
      const rows = group.map((bank) => ({
        ...summarizeQuestions(
          questionsOf.get(bank.id) ?? [],
          new Map((progressOf.get(bank.id) ?? []).map((p) => [p.questionId, p])),
        ),
        id: bank.id,
        title: bank.title,
      }))
      const add = (key: 'total' | 'done' | 'review' | 'answers' | 'correctAnswers') =>
        rows.reduce((n, row) => n + row[key], 0)
      return {
        ...withAccuracy({
          total: add('total'),
          done: add('done'),
          review: add('review'),
          answers: add('answers'),
          correctAnswers: add('correctAnswers'),
        }),
        subject: (group[0].subject ?? '').trim(),
        banks: rows.sort(weakestFirst),
      }
    })
    .sort(weakestFirst)
}
