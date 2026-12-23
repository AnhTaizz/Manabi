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
  /** In Practice mode, questions whose answer has been confirmed/checked. */
  checkedIds: QuestionId[]
  flaggedIds: QuestionId[]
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

/**
 * Detects options that refer to other options by position (e.g. "Cả A và B",
 * "Tất cả các phương án trên", "All of the above"), so shuffling won't break meaning.
 */
const POSITIONAL_PATTERNS = [
  /\bcả\s+[a-d]\s*(?:,|và|&)\s*[a-d]\b/i,
  /\b[a-d]\s*(?:và|&)\s*[a-d]\s*(?:đều\s+)?(?:đúng|sai)\b/i,
  /\bcả\s+(?:hai|ba|bốn|2|3|4)\s+(?:đáp\s+án|phương\s+án|ý|câu)\b/i,
  /\btất\s+cả\s+(?:các\s+)?(?:phương\s+án|đáp\s+án|ý|câu)?\s*(?:trên|đều\s+đúng|đều\s+sai)\b/i,
  /\bkhông\s+có\s+(?:phương\s+án|đáp\s+án|ý|câu)\s+nào\s*(?:trên|đúng)\b/i,
  /\b(?:phương\s+án|đáp\s+án|câu)\s+trên\b/i,
  /\ball\s+of\s+the\s+above\b/i,
  /\bnone\s+of\s+the\s+above\b/i,
  /\bboth\s+[a-d]\s+and\s+[a-d]\b/i,
]

export function hasPositionalOptionReference(options: readonly QuestionOption[]): boolean {
  return options.some((opt) => {
    const text = opt.content.normalize('NFC').trim()
    return POSITIONAL_PATTERNS.some((re) => re.test(text))
  })
}

export function isQuestionGradable(q: Pick<Question, 'options' | 'correctOptionIds'>): boolean {
  return q.options.length >= 2 && q.correctOptionIds.length > 0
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

export function isLegacyExamFile(data: unknown): data is LegacyExamFile {
  if (typeof data !== 'object' || data === null) return false
  const obj = data as Record<string, unknown>
  if (!Array.isArray(obj.questions) || obj.questions.length === 0) return false
  if ('schemaVersion' in obj) return false
  const first = obj.questions[0] as Record<string, unknown> | null
  return (
    typeof first === 'object' &&
    first !== null &&
    Array.isArray(first.options) &&
    (first.options.length === 0 || typeof first.options[0] === 'string') &&
    ('answer' in first || !('correctOptionIds' in first))
  )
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
