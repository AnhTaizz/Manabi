import type { Review } from './schedule'
import type { FolderId } from './types'

export const QUESTION_SCHEMA_VERSION = 1 as const

export type QuestionType = 'single_choice' | 'multiple_choice' | 'true_false'

/** Reserved for future milestones; not yet active in the exam engine. */
export type FutureQuestionType =
  | 'short_answer'
  | 'fill_blank'
  | 'matching'
  | 'image_question'
  | 'listening'

export type QuestionBankId = string
export type QuestionId = string
export type OptionId = string

export interface QuestionOption {
  /** Stable opaque ID (e.g. "opt-0", "o_1"). Never rely on A/B/C/D position as identity. */
  id: OptionId
  content: string
  explanation?: string
}

export interface Question {
  id: QuestionId
  bankId: QuestionBankId
  /** 1-based original order in the source exam/bank. */
  originalIndex: number
  type: QuestionType
  prompt: string
  options: QuestionOption[]
  /** Empty array means undetermined/missing answer: kept in bank, excluded from grading. */
  correctOptionIds: OptionId[]
  explanation?: string
  chapter?: string
  difficulty?: string
  tags?: string[]
  source?: string
  /** When true, option shuffling is disabled for this question to preserve meaning. */
  lockOptionOrder?: boolean
  metadata?: Record<string, unknown>
}

export interface QuestionBank {
  id: QuestionBankId
  title: string
  description: string
  subject?: string
  folderId?: FolderId
  tags: string[]
  createdAt: number
  updatedAt: number
  schemaVersion: typeof QUESTION_SCHEMA_VERSION
  /** Monotonic revision incremented on edits so active exam sessions detect changes. */
  revision: number
  /** Cached total question count for fast Library rendering. */
  questionCount: number
}

export type QuestionProgressStatus = 'unseen' | 'correct' | 'wrong'

export interface QuestionProgress {
  bankId: QuestionBankId
  questionId: QuestionId
  attempts: number
  correctCount: number
  incorrectCount: number
  /** Right answers in a row since the last wrong one. Missing on progress from before MNB-005. */
  correctStreak?: number
  /** When it comes back for review. Missing on progress from before MNB-007, see `questionReview`. */
  review?: Review
  status: QuestionProgressStatus
  flagged: boolean
  lastAnsweredAt: number
}

export type ExamMode = 'practice' | 'exam'

export interface ExamQuestionSnapshot {
  questionId: QuestionId
  originalIndex: number
  type: QuestionType
  prompt: string
  /** Options frozen in the exact display order shown to the learner. */
  options: QuestionOption[]
  correctOptionIds: OptionId[]
  explanation?: string
  chapter?: string
  orderLocked: boolean
}

export interface ExamSession {
  id: string
  bankId: QuestionBankId
  bankTitle: string
  bankRevision: number
  mode: ExamMode
  status: 'in_progress' | 'submitted'
  /** Set once submitted so double-submit always returns the same attempt. */
  attemptId?: string
  questions: ExamQuestionSnapshot[]
  /** questionId -> selected option IDs */
  answers: Record<QuestionId, OptionId[]>
  /** Per-question epoch ms when the learner last selected an answer (for strict deadline enforcement). */
  answerTimestamps?: Record<QuestionId, number>
  /** In Practice mode, questions whose answer has been confirmed/checked. */
  checkedIds: QuestionId[]
  flaggedIds: QuestionId[]
  /** Flags the questions already had at the start, so that clearing one is noticed. */
  initialFlaggedIds?: QuestionId[]
  currentIndex: number
  showExplanation: boolean
  startedAt: number
  /** Absolute epoch ms deadline for timed mock exams; null/undefined if untimed. */
  deadlineAt?: number | null
  durationMinutes?: number | null
  updatedAt: number
  /** Monotonic revision + tabId for multi-tab conflict detection. */
  revision: number
  tabId: string
}

export type QuestionGrade = 'correct' | 'wrong' | 'unanswered'

export interface ExamAttempt {
  id: string
  bankId: QuestionBankId
  bankTitle: string
  mode: ExamMode
  startedAt: number
  completedAt: number
  durationMs: number
  total: number
  correct: number
  wrong: number
  unanswered: number
  /** Exact raw score on 0..10 scale (correct / total * 10); round only for display. */
  rawScore10: number
  accuracyPercent: number
  questions: ExamQuestionSnapshot[]
  answers: Record<QuestionId, OptionId[]>
  flaggedIds: QuestionId[]
}

/*
 * JavaScript's \b only knows ASCII letters, so it sees a word edge before "đ"
 * and none after "ý". These edges know Vietnamese.
 */
const START = '(?<![\\p{L}\\p{N}])'
const END = '(?![\\p{L}\\p{N}])'
const LETTER = '\\(?[a-h]\\)?'
const NOUN =
  '(?:phương\\s+án|đáp\\s+án|lựa\\s+chọn|câu|ý|options?|answers?|choices?|statements?)'
const AND = '(?:và|lẫn|hoặc|hay|cùng|and|or|nor|&|\\+)'

/**
 * Options that point at other options: "Cả A và B", "Tất cả các phương án trên",
 * "Neither A nor B". Shuffling would leave them pointing at the wrong ones.
 * A false match only keeps one question in its original order, so when in doubt
 * these match.
 */
const POSITIONAL_PATTERNS = [
  // A và B; A, B và C; câu A và câu B; A or B; neither A nor B
  `${START}${LETTER}(?:\\s*,\\s*${LETTER})*\\s*,?\\s*${AND}\\s*(?:${NOUN}\\s+)?${LETTER}${END}`,
  // đáp án A; option B
  `${START}${NOUN}\\s+${LETTER}${END}`,
  // chỉ A; chỉ có A; trừ A; only A
  `${START}(?:chỉ(?:\\s+có)?|cả|trừ|only|except)\\s+${LETTER}${END}`,
  // cả hai đều đúng; cả 3 ý trên; tất cả đều sai; tất cả các phương án trên
  `${START}(?:tất\\s+cả|cả|mọi|toàn\\s+bộ)\\s+(?:(?:hai|ba|bốn|năm|[2-8])\\s+)?(?:các\\s+)?(?:${NOUN}\\s+)?(?:trên|đều|ở\\s+trên|nêu\\s+trên)${END}`,
  `${START}(?:tất\\s+cả|cả)\\s+(?:hai|ba|bốn|năm|[2-8]|các)\\s+${NOUN}${END}`,
  // các ý trên; đáp án còn lại; câu khác
  `${START}${NOUN}\\s+(?:trên|ở\\s+trên|nêu\\s+trên|còn\\s+lại|khác|above|below)${END}`,
  // không có đáp án nào đúng; không câu nào
  `${START}không\\s+(?:có\\s+)?${NOUN}\\s+nào${END}`,
  // all of the above; none of these; both of the options
  `${START}(?:all|none|both|neither|either|any)\\s+(?:of\\s+)?(?:the\\s+)?(?:above|these|those|them|two|${NOUN})${END}`,
  '上記|以上(?:の)?(?:すべて|全て)|いずれも|どれも',
].map((source) => new RegExp(source, 'iu'))

/** "A, B" without a joining word, in capitals so that "a, b" in maths is left alone. */
const LETTER_LIST = /(?<![\p{L}\p{N}])[A-H](?:\s*,\s*[A-H])+(?![\p{L}\p{N}])/u

export function hasPositionalOptionReference(options: readonly QuestionOption[]): boolean {
  return options.some((opt) => {
    const text = opt.content.normalize('NFC').trim()
    return LETTER_LIST.test(text) || POSITIONAL_PATTERNS.some((re) => re.test(text))
  })
}

const NAMED_LETTER =
  /(?<![\p{L}\p{N}])(?:[Đđ]áp\s+án|[Pp]hương\s+án|[Ll]ựa\s+chọn|[Cc]âu|[Ýý]|[Cc]họn|[Oo]ptions?|[Aa]nswers?|[Cc]hoices?)(?:\s+(?:đúng|là|is))*\s*:?\s*\(?[A-H]\)?(?![\p{L}\p{N}])/u

/** "Đáp án B đúng vì…": right only while the options stay in their original order. */
export function namesOptionLetter(text: string | undefined): boolean {
  return text !== undefined && NAMED_LETTER.test(text.normalize('NFC'))
}

/** Whether the options must be shown in their original order to keep their meaning. */
export function needsOriginalOptionOrder(
  q: Pick<Question, 'prompt' | 'options' | 'explanation' | 'lockOptionOrder'>,
): boolean {
  return (
    q.lockOptionOrder === true ||
    hasPositionalOptionReference(q.options) ||
    namesOptionLetter(q.explanation) ||
    namesOptionLetter(q.prompt)
  )
}

/**
 * A question can be graded when its key names options it really has, and as many
 * of them as its type allows. Anything else would always count as wrong, or let
 * two different answers both count as right.
 */
export function isQuestionGradable(
  q: Pick<Question, 'options' | 'correctOptionIds'> & { type?: QuestionType },
): boolean {
  if (q.options.length < 2 || q.correctOptionIds.length === 0) return false
  if (q.type !== undefined && q.type !== 'multiple_choice' && q.correctOptionIds.length > 1) {
    return false
  }
  const ids = new Set(q.options.map((o) => o.id))
  return q.correctOptionIds.every((id) => ids.has(id))
}

export interface LegacyExamQuestion {
  id: string
  prompt: string
  options: string[]
  answer: number
  explanation?: string
}

export interface LegacyExamFile {
  version: 1
  id?: string
  title?: string
  description?: string
  subject?: string
  questions: LegacyExamQuestion[]
}

const LEGACY_FIELDS = new Set(['id', 'prompt', 'options', 'answer', 'explanation'])

/**
 * True only when every question has the old shape and nothing more. A file that
 * mixes shapes or adds fields goes through the v1 reader, which keeps them.
 */
export function isLegacyExamFile(data: unknown): data is LegacyExamFile {
  if (typeof data !== 'object' || data === null) return false
  const obj = data as Record<string, unknown>
  if (!Array.isArray(obj.questions) || obj.questions.length === 0) return false
  if ('schemaVersion' in obj) return false
  return obj.questions.every((raw) => {
    if (typeof raw !== 'object' || raw === null) return false
    const q = raw as Record<string, unknown>
    return (
      Array.isArray(q.options) &&
      q.options.every((o) => typeof o === 'string') &&
      (typeof q.id === 'string' || q.id === undefined) &&
      (Number.isInteger(q.answer) || q.answer === undefined || q.answer === null) &&
      Object.keys(q).every((key) => LEGACY_FIELDS.has(key))
    )
  })
}

/**
 * Converts legacy `samples/exam.json` (0-based `answer` index, `options: string[]`)
 * into Schema v1 shape, preserving original order and deterministic stable option IDs.
 */
export function adaptLegacyExamJson(raw: LegacyExamFile): {
  schemaVersion: 1
  id?: string
  title?: string
  description?: string
  subject?: string
  questions: Array<{
    id: string
    originalIndex: number
    type: QuestionType
    prompt: string
    options: QuestionOption[]
    correctOptionIds: string[]
    explanation?: string
    /** Preserves raw answer index for validation error reporting when out of range. */
    _invalidAnswerIndex?: number
  }>
} {
  return {
    schemaVersion: 1,
    id: typeof raw.id === 'string' ? raw.id : undefined,
    title: typeof raw.title === 'string' ? raw.title : undefined,
    description: typeof raw.description === 'string' ? raw.description : undefined,
    subject: typeof raw.subject === 'string' ? raw.subject : undefined,
    questions: raw.questions.map((q, idx) => {
      const opts: QuestionOption[] = (Array.isArray(q.options) ? q.options : []).map((text, oi) => ({
        id: `opt-${oi}`,
        content: typeof text === 'string' ? text : String(text ?? ''),
      }))
      const hasAnswer = typeof q.answer === 'number' && Number.isInteger(q.answer)
      const inRange = hasAnswer && q.answer >= 0 && q.answer < opts.length
      return {
        id: typeof q.id === 'string' ? q.id : '',
        originalIndex: idx + 1,
        type: 'single_choice',
        prompt: typeof q.prompt === 'string' ? q.prompt : '',
        options: opts,
        correctOptionIds: inRange ? [opts[q.answer].id] : [],
        explanation: typeof q.explanation === 'string' ? q.explanation : undefined,
        ...(hasAnswer && !inRange ? { _invalidAnswerIndex: q.answer } : {}),
      }
    }),
  }
}
