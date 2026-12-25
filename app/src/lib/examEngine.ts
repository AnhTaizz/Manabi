import { shuffle } from './shuffle'
import {
  isQuestionGradable,
  needsOriginalOptionOrder,
  type ExamAttempt,
  type ExamQuestionSnapshot,
  type ExamSession,
  type OptionId,
  type Question,
  type QuestionGrade,
  type QuestionId,
  type QuestionProgress,
} from './questionSchema'

export type ExamScope = 'all' | 'range' | 'chapter' | 'unseen' | 'wrong' | 'flagged' | 'custom_ids'

export interface ExamSelectionConfig {
  scope: ExamScope
  /** 1-based inclusive range on `originalIndex` when scope === 'range'. */
  rangeStart?: number
  rangeEnd?: number
  chapter?: string
  customQuestionIds?: QuestionId[]
  /** Max number of questions to include (omit or 0 for all matching). */
  count?: number
  shuffleQuestions: boolean
  shuffleOptions: boolean
}

export interface ExamSelectionResult {
  snapshots: ExamQuestionSnapshot[]
  excludedUngradableCount: number
}

/**
 * Selects and freezes questions for a Practice or Mock Exam session.
 * - Preserves exact 1-based `originalIndex` range (e.g. 100..150 = 51 questions).
 * - Excludes ungradable questions (missing correct answer) and reports count.
 * - Respects `lockOptionOrder` and positional option references when shuffling options.
 */
export function selectExamQuestions(
  allQuestions: readonly Question[],
  progressMap: ReadonlyMap<QuestionId, QuestionProgress>,
  config: ExamSelectionConfig,
): ExamSelectionResult {
  const ordered = [...allQuestions].sort((a, b) => a.originalIndex - b.originalIndex)

  let filtered: Question[]
  switch (config.scope) {
    case 'range': {
      // A reversed range matches nothing; the setup screen says so.
      const start = config.rangeStart ?? 1
      const end = config.rangeEnd ?? Infinity
      filtered = ordered.filter((q) => q.originalIndex >= start && q.originalIndex <= end)
      break
    }
    case 'chapter': {
      filtered = ordered.filter((q) => (q.chapter ?? '') === (config.chapter ?? ''))
      break
    }
    case 'unseen': {
      filtered = ordered.filter((q) => {
        const p = progressMap.get(q.id)
        return !p || p.attempts === 0
      })
      break
    }
    case 'wrong': {
      filtered = ordered.filter((q) => progressMap.get(q.id)?.status === 'wrong')
      break
    }
    case 'flagged': {
      filtered = ordered.filter((q) => progressMap.get(q.id)?.flagged === true)
      break
    }
    case 'custom_ids': {
      const set = new Set(config.customQuestionIds ?? [])
      filtered = ordered.filter((q) => set.has(q.id))
      break
    }
    case 'all':
    default:
      filtered = ordered
  }

  const gradable = filtered.filter(isQuestionGradable)
  const excludedUngradableCount = filtered.length - gradable.length

  let chosen = config.shuffleQuestions ? shuffle(gradable) : gradable
  if (config.count && config.count > 0 && config.count < chosen.length) {
    chosen = chosen.slice(0, config.count)
  }

  const snapshots: ExamQuestionSnapshot[] = chosen.map((q) => {
    const orderLocked = needsOriginalOptionOrder(q)
    const displayOptions =
      config.shuffleOptions && !orderLocked ? shuffle(q.options) : [...q.options]
    return {
      questionId: q.id,
      originalIndex: q.originalIndex,
      type: q.type,
      prompt: q.prompt,
      options: displayOptions,
      correctOptionIds: [...q.correctOptionIds],
      explanation: q.explanation,
      chapter: q.chapter,
      orderLocked,
    }
  })

  return { snapshots, excludedUngradableCount }
}

/**
 * Grades a single question by stable option IDs.
 * - Empty selection -> 'unanswered' (distinct from 'wrong').
 * - single_choice / true_false -> exact match on single option ID.
 * - multiple_choice -> exact set equality (missing or extra option = 'wrong', no partial credit).
 */
export function gradeQuestion(
  snapshot: Pick<ExamQuestionSnapshot, 'type' | 'correctOptionIds'>,
  selectedOptionIds: readonly OptionId[] | undefined,
): QuestionGrade {
  const picked = [...new Set(selectedOptionIds ?? [])]
  if (picked.length === 0) return 'unanswered'

  const expected = new Set(snapshot.correctOptionIds)
  if (snapshot.type === 'multiple_choice') {
    if (picked.length !== expected.size) return 'wrong'
    return picked.every((id) => expected.has(id)) ? 'correct' : 'wrong'
  }

  return picked.length === 1 && expected.has(picked[0]) ? 'correct' : 'wrong'
}

export interface GradedExamSummary {
  total: number
  correct: number
  wrong: number
  unanswered: number
  /** Exact raw score on 0..10 scale (correct / total * 10). */
  rawScore10: number
  accuracyPercent: number
  perQuestion: Record<QuestionId, QuestionGrade>
}

export function gradeExamSession(
  session: Pick<ExamSession, 'questions' | 'answers'>,
): GradedExamSummary {
  let correct = 0
  let wrong = 0
  let unanswered = 0
  const perQuestion: Record<QuestionId, QuestionGrade> = {}

  for (const q of session.questions) {
    const result = gradeQuestion(q, session.answers[q.questionId])
    perQuestion[q.questionId] = result
    if (result === 'correct') correct++
    else if (result === 'wrong') wrong++
    else unanswered++
  }

  const total = session.questions.length
  const rawScore10 = total === 0 ? 0 : (correct / total) * 10
  const accuracyPercent = percentCorrect(correct, total)

  return {
    total,
    correct,
    wrong,
    unanswered,
    rawScore10,
    accuracyPercent,
    perQuestion,
  }
}

/**
 * Rounds to `digits` decimals, but never up to `max` or down to 0 unless the
 * value is exactly that: 4999 right out of 5000 must not read as a perfect score.
 */
function roundHonestly(value: number, max: number, digits: number): number {
  if (value <= 0 || value >= max) return value <= 0 ? 0 : max
  const unit = 10 ** digits
  // The nudge undoes binary fractions such as 0.22499999999999998 for 9/400.
  const rounded = Math.round(value * unit + 1e-9)
  return Math.min(max * unit - 1, Math.max(1, rounded)) / unit
}

export function percentCorrect(correct: number, total: number): number {
  return total === 0 ? 0 : roundHonestly((correct / total) * 100, 100, 1)
}

/** Formats raw 0..10 score cleanly for display (rounded to at most 2 decimals). */
export function formatScore10(rawScore10: number): string {
  const rounded = roundHonestly(rawScore10, 10, 2)
  return rounded.toLocaleString('vi-VN', { maximumFractionDigits: 2 })
}

/** Questions with something picked; a cleared answer is stored as an empty list and does not count. */
export function countAnswered(session: Pick<ExamSession, 'questions' | 'answers'>): number {
  return session.questions.filter((q) => (session.answers[q.questionId]?.length ?? 0) > 0).length
}

export function getWrongQuestionIds(attempt: Pick<ExamAttempt, 'questions' | 'answers'>): QuestionId[] {
  return attempt.questions
    .filter((q) => gradeQuestion(q, attempt.answers[q.questionId]) === 'wrong')
    .map((q) => q.questionId)
}
