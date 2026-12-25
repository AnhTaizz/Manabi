import { t } from '../i18n/vi'
import { db } from './db'
import { newId } from './id'
import { withReading } from './reading'
import { parseReview } from './schedule'
import { clearTabData } from './draft'
import { clearPlaces } from './place'
import {
  DEFAULT_REVIEW_SIZE,
  DEFAULT_SETTINGS,
  REVIEW_SIZES,
  type Folder,
  type ModeStats,
  type Progress,
  type Settings,
  type StudySet,
  type Term,
} from './types'
import type { SetExport } from './exportSet'
import {
  QUESTION_SCHEMA_VERSION,
  isQuestionGradable,
  type ExamAttempt,
  type ExamQuestionSnapshot,
  type ExamSession,
  type Question,
  type QuestionBank,
  type QuestionOption,
  type QuestionProgress,
  type QuestionType,
} from './questionSchema'

/** Newest file layout this build understands. */
const BACKUP_VERSION = 2

/** Preferences. When this device last made a backup is its own affair. */
export type BackupSettings = Omit<Settings, 'id' | 'lastBackupAt' | 'installBannerDismissed'>

export interface LibraryBackup {
  format: 'openquiz-library'
  version: 1 | 2
  exportedAt: number
  sets: StudySet[]
  folders: Folder[]
  progress: Progress[]
  modeStats: ModeStats[]
  questionBanks?: QuestionBank[]
  questions?: Question[]
  examAttempts?: ExamAttempt[]
  questionProgress?: QuestionProgress[]
  examSessions?: ExamSession[]
  settings?: BackupSettings
}

function preferences(settings: Partial<Settings>): BackupSettings {
  const { id: _id, lastBackupAt: _at, installBannerDismissed: _banner, ...rest } = {
    ...DEFAULT_SETTINGS,
    ...settings,
  }
  return rest
}

/** One transaction, so that an exam submitted meanwhile is in the file fully or not at all. */
export function exportLibrary(): Promise<LibraryBackup> {
  return db.transaction('r', db.tables, readLibrary)
}

async function readLibrary(): Promise<LibraryBackup> {
  const [
    sets,
    folders,
    progress,
    modeStats,
    questionBanks,
    questions,
    examAttempts,
    questionProgress,
    examSessions,
    settings,
  ] = await Promise.all([
    db.sets.toArray(),
    db.folders.toArray(),
    db.progress.toArray(),
    db.modeStats.toArray(),
    db.questionBanks.toArray(),
    db.questions.toArray(),
    db.examAttempts.toArray(),
    db.questionProgress.toArray(),
    db.examSessions.toArray(),
    db.settings.get('singleton'),
  ])
  return {
    format: 'openquiz-library',
    version: BACKUP_VERSION,
    exportedAt: Date.now(),
    sets,
    folders,
    progress,
    modeStats,
    questionBanks,
    questions,
    examAttempts,
    questionProgress,
    examSessions,
    ...(settings ? { settings: preferences(settings) } : {}),
  }
}

export type ImportResult =
  /** `skipped` counts damaged rows that were left out during explicit partial recovery. */
  | { ok: true; sets: number; banks?: number; skipped?: number; kind: 'library' | 'set' }
  | { ok: false; error: string; issues?: string[] }

export interface BankReplacementImpact {
  id: string
  title: string
  existingCount: number
  incomingCount: number
  isOlder: boolean
}

export interface SetReplacementImpact {
  id: string
  title: string
  existingCount: number
  incomingCount: number
  isOlder: boolean
}

export interface RestoreImpact {
  setsCount: number
  banksCount: number
  replacingSets: number
  replacingSetDetails: SetReplacementImpact[]
  replacingBanks: BankReplacementImpact[]
  skippedBanks: string[]
}

export type BackupInspection =
  | ({
      ok: true
      kind: 'library' | 'set'
    } & RestoreImpact)
  | {
      ok: false
      error: string
      issues: string[]
      canPartialRecover: boolean
      partialImpact?: RestoreImpact
    }

function isTermish(value: unknown): value is Term {
  if (typeof value !== 'object' || value === null) return false
  const term = value as Record<string, unknown>
  return typeof term.term === 'string' && typeof term.definition === 'string'
}

function normalizeTerms(raw: unknown): Term[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(isTermish).map((term) =>
    withReading({
      id: typeof term.id === 'string' ? term.id : newId(),
      term: term.term,
      definition: term.definition,
      reading: term.reading,
      starred: Boolean(term.starred),
      image: typeof term.image === 'string' ? term.image : undefined,
    }),
  )
}

function normalizeSet(raw: Record<string, unknown>): StudySet | null {
  const terms = normalizeTerms(raw.terms)
  if (terms.length === 0) return null
  const now = Date.now()
  return {
    id: typeof raw.id === 'string' ? raw.id : newId(),
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : t.set.imported,
    description: typeof raw.description === 'string' ? raw.description : '',
    terms,
    folderId: typeof raw.folderId === 'string' ? raw.folderId : undefined,
    termLang: typeof raw.termLang === 'string' ? raw.termLang : 'en-US',
    defLang: typeof raw.defLang === 'string' ? raw.defLang : 'en-US',
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
  }
}

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isId = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
const num = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : []

function normalizeFolder(raw: Row): Folder | null {
  if (!isId(raw.id) || typeof raw.name !== 'string') return null
  return { ...raw, id: raw.id, name: raw.name, createdAt: num(raw.createdAt) }
}

function normalizeProgress(raw: Row): Progress | null {
  if (!isId(raw.setId) || !isId(raw.termId)) return null
  const { review: rawReview, ...rest } = raw
  const review = parseReview(rawReview)
  return {
    ...(rest as unknown as Progress),
    ...(review ? { review } : {}),
    box: num(raw.box),
    status: raw.status === 'mastered' || raw.status === 'learning' ? raw.status : 'new',
    seen: num(raw.seen),
    correct: num(raw.correct),
    incorrect: num(raw.incorrect),
    lastSeen: num(raw.lastSeen),
  }
}

function normalizeModeStats(raw: Row): ModeStats | null {
  if (!isId(raw.id) || !isId(raw.setId) || !isId(raw.mode)) return null
  return { ...(raw as unknown as ModeStats), plays: num(raw.plays), lastPlayed: num(raw.lastPlayed) }
}

function normalizeBank(raw: Row): QuestionBank | null {
  // Require both id and non-empty title so an id-only stub can never replace a real bank.
  if (!isId(raw.id) || typeof raw.title !== 'string' || !raw.title.trim()) return null
  return {
    ...(raw as unknown as QuestionBank),
    title: raw.title.trim(),
    description: str(raw.description),
    subject: str(raw.subject) || undefined,
    folderId: str(raw.folderId) || undefined,
    tags: strings(raw.tags),
    createdAt: num(raw.createdAt),
    updatedAt: num(raw.updatedAt),
    schemaVersion: QUESTION_SCHEMA_VERSION,
    revision: num(raw.revision, 1),
  }
}

const TYPES: readonly unknown[] = ['single_choice', 'multiple_choice', 'true_false']

/**
 * Validates a question or exam snapshot strictly.
 * Rejects missing/empty options, duplicate option IDs, unsupported types,
 * and non-empty correctOptionIds that do not match the options (never silently wipes keys).
 */
function normalizeAsked(raw: Row): Omit<ExamQuestionSnapshot, 'questionId' | 'orderLocked'> | null {
  if (typeof raw.prompt !== 'string' || !raw.prompt.trim() || !Array.isArray(raw.options)) return null
  if (raw.type !== undefined && !TYPES.includes(raw.type)) return null
  const options: QuestionOption[] = []
  for (const o of raw.options) {
    if (!isRow(o) || !isId(o.id) || typeof o.content !== 'string' || !o.content.trim()) return null
    if (options.some((seen) => seen.id === o.id)) return null
    options.push(o as unknown as QuestionOption)
  }
  if (options.length < 2) return null
  const type = (raw.type ?? 'single_choice') as QuestionType
  if (raw.correctOptionIds !== undefined && !Array.isArray(raw.correctOptionIds)) return null
  const rawKeys = Array.isArray(raw.correctOptionIds) ? raw.correctOptionIds : []
  if (rawKeys.some((k) => typeof k !== 'string' || !k)) return null
  const key = rawKeys as string[]
  if (key.length > 0 && !isQuestionGradable({ type, options, correctOptionIds: key })) {
    return null
  }
  return {
    ...(raw as unknown as ExamQuestionSnapshot),
    type,
    originalIndex: num(raw.originalIndex, 1),
    options,
    correctOptionIds: key,
  }
}

function normalizeQuestion(raw: Row): Question | null {
  if (!isId(raw.id) || !isId(raw.bankId)) return null
  return normalizeAsked(raw) as Question | null
}

function normalizeAnswers(raw: unknown): Record<string, string[]> {
  if (!isRow(raw)) return {}
  return Object.fromEntries(Object.entries(raw).map(([id, picked]) => [id, strings(picked)]))
}

/** Exams keep their own copy of the questions; one that is damaged spoils the score. */
function normalizeExam<T extends ExamAttempt | ExamSession>(raw: Row): T | null {
  if (!isId(raw.id) || !isId(raw.bankId) || !Array.isArray(raw.questions)) return null
  if (raw.mode !== 'practice' && raw.mode !== 'exam') return null
  const questions: ExamQuestionSnapshot[] = []
  for (const q of raw.questions) {
    const asked = isRow(q) && isId(q.questionId) ? normalizeAsked(q) : null
    if (!asked) return null
    questions.push(asked as ExamQuestionSnapshot)
  }
  if (questions.length === 0) return null
  return {
    ...(raw as unknown as T),
    bankTitle: str(raw.bankTitle),
    questions,
    answers: normalizeAnswers(raw.answers),
    flaggedIds: strings(raw.flaggedIds),
    startedAt: num(raw.startedAt),
  }
}

function normalizeAttempt(raw: Row): ExamAttempt | null {
  const counts = [raw.total, raw.correct, raw.wrong, raw.unanswered, raw.rawScore10, raw.completedAt]
  if (counts.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return null
  const exam = normalizeExam<ExamAttempt>(raw)
  return exam && { ...exam, durationMs: num(raw.durationMs), accuracyPercent: num(raw.accuracyPercent) }
}

function normalizeSession(raw: Row): ExamSession | null {
  if (raw.status !== 'in_progress' && raw.status !== 'submitted') return null
  const exam = normalizeExam<ExamSession>(raw)
  if (!exam) return null
  return {
    ...exam,
    checkedIds: strings(raw.checkedIds),
    currentIndex: Math.min(Math.max(0, Math.trunc(num(raw.currentIndex))), exam.questions.length - 1),
    updatedAt: num(raw.updatedAt),
    revision: num(raw.revision, 1),
    tabId: str(raw.tabId),
  }
}

function normalizeQuestionProgress(raw: Row): QuestionProgress | null {
  if (!isId(raw.bankId) || !isId(raw.questionId)) return null
  const { correctStreak, review: rawReview, ...rest } = raw
  const review = parseReview(rawReview)
  return {
    ...(rest as unknown as QuestionProgress),
    ...(typeof correctStreak === 'number' && correctStreak >= 0
      ? { correctStreak: Math.trunc(correctStreak) }
      : {}),
    ...(review ? { review } : {}),
    attempts: num(raw.attempts),
    correctCount: num(raw.correctCount),
    incorrectCount: num(raw.incorrectCount),
    status: raw.status === 'correct' || raw.status === 'wrong' ? raw.status : 'unseen',
    flagged: raw.flagged === true,
    lastAnsweredAt: num(raw.lastAnsweredAt),
  }
}

/** Keeps the preferences whose values make sense, one by one. */
function normalizeSettings(raw: unknown): Partial<BackupSettings> {
  if (!isRow(raw)) return {}
  const defaults = preferences({
    kanjiOnly: false,
    reviewSize: DEFAULT_REVIEW_SIZE,
    reviewBy: 'written',
  }) as unknown as Row
  const kept = Object.entries(raw).filter(
    ([key, value]) =>
      typeof value === typeof defaults[key] &&
      (key !== 'theme' || ['light', 'dark', 'system'].includes(value as string)) &&
      (key !== 'promptSide' || ['term', 'definition'].includes(value as string)) &&
      (key !== 'reviewSize' || REVIEW_SIZES.includes(value as number)) &&
      (key !== 'reviewBy' || ['written', 'flip'].includes(value as string)),
  )
  return Object.fromEntries(kept) as Partial<BackupSettings>
}

/** Rows of one table: usable, the first with each key, and how many were damaged or duplicated. */
function readRows<T>(raw: unknown, normalize: (row: Row) => T | null, key: (row: T) => string) {
  const rows = new Map<string, T>()
  let skipped = 0
  let duplicates = 0
  for (const item of Array.isArray(raw) ? raw : []) {
    const row = isRow(item) ? normalize(item) : null
    if (row === null) skipped++
    else if (rows.has(key(row))) {
      skipped++
      duplicates++
    } else rows.set(key(row), row)
  }
  return { rows: [...rows.values()], skipped, duplicates }
}

const TABLE_KEYS = [
  'sets',
  'folders',
  'progress',
  'modeStats',
  'questionBanks',
  'questions',
  'examAttempts',
  'questionProgress',
  'examSessions',
] as const

interface ValidatedLibrary {
  sets: StudySet[]
  folders: Folder[]
  progress: Progress[]
  modeStats: ModeStats[]
  banks: QuestionBank[]
  questions: Question[]
  attempts: ExamAttempt[]
  answered: QuestionProgress[]
  sessions: ExamSession[]
  settings: Partial<BackupSettings>
  /** Banks that have damaged/missing/mismatched questions and must NEVER overwrite good local data. */
  damagedBankIds: Set<string>
  issues: string[]
  skipped: number
}

function validateLibraryPayload(data: Record<string, unknown>):
  | { ok: true; payload: ValidatedLibrary }
  | { ok: false; error: string; issues: string[] } {
  if (data.version !== undefined) {
    if (typeof data.version !== 'number' || !Number.isInteger(data.version) || data.version < 1) {
      return { ok: false, error: t.backup.invalidVersion, issues: [t.backup.invalidVersion] }
    }
    if (data.version > BACKUP_VERSION) {
      return { ok: false, error: t.backup.newerVersion, issues: [t.backup.newerVersion] }
    }
  }

  const issues: string[] = []
  for (const key of TABLE_KEYS) {
    if (data[key] !== undefined && !Array.isArray(data[key])) {
      issues.push(`Trường "${key}" không phải danh sách hợp lệ.`)
    }
  }
  if (issues.length > 0) {
    return { ok: false, error: t.backup.corruptBackup(issues.length), issues }
  }

  const sets = readRows(data.sets, normalizeSet, (s) => s.id)
  const folders = readRows(data.folders, normalizeFolder, (f) => f.id)
  const progress = readRows(data.progress, normalizeProgress, (p) => `${p.setId} ${p.termId}`)
  const modeStats = readRows(data.modeStats, normalizeModeStats, (m) => m.id)
  const banks = readRows(data.questionBanks, normalizeBank, (b) => b.id)
  const questions = readRows(data.questions, normalizeQuestion, (q) => `${q.bankId} ${q.id}`)
  const attempts = readRows(data.examAttempts, normalizeAttempt, (a) => a.id)
  const answered = readRows(
    data.questionProgress,
    normalizeQuestionProgress,
    (p) => `${p.bankId} ${p.questionId}`,
  )
  const sessions = readRows(data.examSessions, normalizeSession, (s) => s.id)
  const settings = normalizeSettings(data.settings)

  const damagedBankIds = new Set<string>()
  const rawBanks = Array.isArray(data.questionBanks) ? data.questionBanks : []

  if (rawBanks.length > 0 && data.questions === undefined) {
    issues.push('Tệp sao lưu có ngân hàng đề nhưng thiếu danh sách câu hỏi ("questions").')
    for (const b of banks.rows) damagedBankIds.add(b.id)
  }

  if (banks.skipped > 0) {
    issues.push(`Có ${banks.skipped} ngân hàng đề thiếu thông tin bắt buộc hoặc trùng ID.`)
  }
  if (questions.skipped > 0) {
    issues.push(
      questions.duplicates > 0
        ? `Có ${questions.skipped} câu hỏi lỗi hoặc trùng ID (${questions.duplicates} câu trùng ID).`
        : `Có ${questions.skipped} câu hỏi bị lỗi cấu trúc hoặc đáp án không hợp lệ.`,
    )
    // Mark every bank that had a damaged/duplicate question row as damaged.
    for (const rawQ of Array.isArray(data.questions) ? data.questions : []) {
      if (isRow(rawQ) && isId(rawQ.bankId)) {
        const norm = normalizeQuestion(rawQ)
        if (!norm) damagedBankIds.add(rawQ.bankId)
      }
    }
    if (questions.duplicates > 0) {
      const seen = new Set<string>()
      for (const rawQ of Array.isArray(data.questions) ? data.questions : []) {
        if (isRow(rawQ) && isId(rawQ.bankId) && isId(rawQ.id)) {
          const k = `${rawQ.bankId} ${rawQ.id}`
          if (seen.has(k)) damagedBankIds.add(rawQ.bankId)
          else seen.add(k)
        }
      }
    }
  }

  const bankIdSet = new Set(banks.rows.map((b) => b.id))
  const danglingQuestions = questions.rows.filter((q) => !bankIdSet.has(q.bankId))
  if (danglingQuestions.length > 0) {
    issues.push(`Có ${danglingQuestions.length} câu hỏi tham chiếu ngân hàng không tồn tại trong tệp.`)
  }

  // Verify declared questionCount on each bank matches actual valid questions in the file.
  const actualCountByBank = new Map<string, number>()
  for (const q of questions.rows) {
    if (bankIdSet.has(q.bankId)) {
      actualCountByBank.set(q.bankId, (actualCountByBank.get(q.bankId) ?? 0) + 1)
    }
  }
  for (const rawB of rawBanks) {
    if (!isRow(rawB) || !isId(rawB.id) || !bankIdSet.has(rawB.id)) continue
    const actual = actualCountByBank.get(rawB.id) ?? 0
    if (typeof rawB.questionCount === 'number' && Number.isFinite(rawB.questionCount) && rawB.questionCount !== actual) {
      issues.push(
        `Ngân hàng "${str(rawB.title) || rawB.id}" khai báo ${rawB.questionCount} câu nhưng chỉ có ${actual} câu hợp lệ.`,
      )
      damagedBankIds.add(rawB.id)
    }
  }

  if (folders.skipped > 0) issues.push(`Có ${folders.skipped} thư mục không hợp lệ.`)
  if (attempts.skipped > 0) issues.push(`Có ${attempts.skipped} bản ghi lịch sử thi không hợp lệ.`)
  if (sessions.skipped > 0) issues.push(`Có ${sessions.skipped} phiên thi đang làm không hợp lệ.`)

  const skipped = [folders, progress, modeStats, banks, questions, attempts, answered, sessions]
    .map((table) => table.skipped)
    .reduce((a, b) => a + b, 0) + danglingQuestions.length

  if (sets.rows.length === 0 && banks.rows.length === 0) {
    return {
      ok: false,
      error: issues.length > 0 ? t.backup.corruptBackup(issues.length) : t.backup.emptyLibrary,
      issues: issues.length > 0 ? issues : [t.backup.emptyLibrary],
    }
  }

  return {
    ok: true,
    payload: {
      sets: sets.rows,
      folders: folders.rows,
      progress: progress.rows,
      modeStats: modeStats.rows,
      banks: banks.rows,
      questions: questions.rows.filter((q) => bankIdSet.has(q.bankId)),
      attempts: attempts.rows,
      answered: answered.rows,
      sessions: sessions.rows,
      settings,
      damagedBankIds,
      issues,
      skipped,
    },
  }
}

async function computeRestoreImpact(
  sets: StudySet[],
  banks: QuestionBank[],
  questions: Question[],
  skippedBanks: string[],
): Promise<RestoreImpact> {
  const existingSets = await db.sets.bulkGet(sets.map((s) => s.id))
  const replacingSetDetails: SetReplacementImpact[] = []
  sets.forEach((incoming, i) => {
    const existing = existingSets[i]
    if (!existing) return
    replacingSetDetails.push({
      id: incoming.id,
      title: incoming.title,
      existingCount: existing.terms.length,
      incomingCount: incoming.terms.length,
      isOlder: incoming.updatedAt > 0 && existing.updatedAt > 0 && incoming.updatedAt < existing.updatedAt,
    })
  })

  const existingBanks = await db.questionBanks.bulkGet(banks.map((b) => b.id))
  const qCountByBank = new Map<string, number>()
  for (const q of questions) {
    qCountByBank.set(q.bankId, (qCountByBank.get(q.bankId) ?? 0) + 1)
  }
  const replacingBanks: BankReplacementImpact[] = []
  banks.forEach((incoming, i) => {
    const existing = existingBanks[i]
    if (!existing) return
    replacingBanks.push({
      id: incoming.id,
      title: incoming.title,
      existingCount: existing.questionCount,
      incomingCount: qCountByBank.get(incoming.id) ?? 0,
      isOlder: incoming.updatedAt > 0 && existing.updatedAt > 0 && incoming.updatedAt < existing.updatedAt,
    })
  })

  return {
    setsCount: sets.length,
    banksCount: banks.length,
    replacingSets: replacingSetDetails.length,
    replacingSetDetails,
    replacingBanks,
    skippedBanks,
  }
}

/**
 * Validates a backup file and inspects what existing data on this device would be replaced,
 * without writing anything to IndexedDB. Reuses the exact same impact calculation for both
 * full restore and user-confirmed partial recovery.
 */
export async function inspectBackup(json: string): Promise<BackupInspection> {
  let parsed: unknown
  try {
    parsed = JSON.parse(json.replace(/^\uFEFF/, ''))
  } catch {
    return { ok: false, error: t.backup.invalidJson, issues: [t.backup.invalidJson], canPartialRecover: false }
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, error: t.backup.unknownFile, issues: [t.backup.unknownFile], canPartialRecover: false }
  }

  const data = parsed as Record<string, unknown>

  if (data.format === 'openquiz-library') {
    const validated = validateLibraryPayload(data)
    if (!validated.ok) {
      return { ok: false, error: validated.error, issues: validated.issues, canPartialRecover: false }
    }
    const { payload } = validated
    if (payload.issues.length > 0) {
      const intactBanks = payload.banks.filter((b) => !payload.damagedBankIds.has(b.id))
      const intactBankIds = new Set(intactBanks.map((b) => b.id))
      const intactQuestions = payload.questions.filter((q) => intactBankIds.has(q.bankId))
      const skippedBanks = payload.banks
        .filter((b) => payload.damagedBankIds.has(b.id))
        .map((b) => b.title || b.id)
      const canPartialRecover = payload.sets.length > 0 || intactBanks.length > 0
      const partialImpact = canPartialRecover
        ? await computeRestoreImpact(payload.sets, intactBanks, intactQuestions, skippedBanks)
        : undefined
      return {
        ok: false,
        error: t.backup.corruptBackup(payload.issues.length),
        issues: payload.issues,
        canPartialRecover,
        ...(partialImpact ? { partialImpact } : {}),
      }
    }

    const impact = await computeRestoreImpact(payload.sets, payload.banks, payload.questions, [])
    return {
      ok: true,
      kind: 'library',
      ...impact,
    }
  }

  if (data.format === 'openquiz-set' || Array.isArray(data.terms)) {
    const single = data as unknown as SetExport
    const set = normalizeSet({ ...data, id: newId(), title: single.title })
    if (!set) {
      return { ok: false, error: t.backup.emptySet, issues: [t.backup.emptySet], canPartialRecover: false }
    }
    return {
      ok: true,
      kind: 'set',
      setsCount: 1,
      banksCount: 0,
      replacingSets: 0,
      replacingSetDetails: [],
      replacingBanks: [],
      skippedBanks: [],
    }
  }

  return { ok: false, error: t.backup.unknownFile, issues: [t.backup.unknownFile], canPartialRecover: false }
}

/**
 * Restores a whole-library backup (v1 or v2) or a single exported set.
 *
 * Validation completes BEFORE any destructive write: by default (`allowPartial: false`),
 * a backup with structural or integrity errors is rejected completely so good data on
 * this device is never wiped. Partial recovery requires explicit opt-in (`allowPartial: true`)
 * and still refuses to overwrite any bank whose questions in the file are damaged.
 */
export async function importBackup(
  json: string,
  options?: { allowPartial?: boolean },
): Promise<ImportResult> {
  let parsed: unknown
  try {
    parsed = JSON.parse(json.replace(/^\uFEFF/, ''))
  } catch {
    return { ok: false, error: t.backup.invalidJson }
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, error: t.backup.unknownFile }
  }

  const data = parsed as Record<string, unknown>

  if (data.format === 'openquiz-library') {
    const validated = validateLibraryPayload(data)
    if (!validated.ok) {
      return { ok: false, error: validated.error, issues: validated.issues }
    }
    const { payload } = validated
    if (payload.issues.length > 0 && !options?.allowPartial) {
      return {
        ok: false,
        error: t.backup.corruptBackup(payload.issues.length),
        issues: payload.issues,
      }
    }
    try {
      return await restoreLibrary(payload)
    } catch {
      return { ok: false, error: t.backup.failed }
    }
  }

  if (data.format === 'openquiz-set' || Array.isArray(data.terms)) {
    const single = data as unknown as SetExport
    // A single-set export has no ids, so it always lands as a new set.
    const set = normalizeSet({ ...data, id: newId(), title: single.title })
    if (!set) return { ok: false, error: t.backup.emptySet }
    set.terms = set.terms.map((term) => ({ ...term, id: newId() }))
    await db.sets.put(set)
    return { ok: true, sets: 1, kind: 'set' }
  }

  return { ok: false, error: t.backup.unknownFile }
}

async function restoreLibrary(payload: ValidatedLibrary): Promise<ImportResult> {
  // Even in explicit partial recovery, NEVER overwrite a bank that had damaged/missing questions.
  const safeBanks = payload.banks.filter((b) => !payload.damagedBankIds.has(b.id))
  const safeBankIds = new Set(safeBanks.map((b) => b.id))
  const ofBanks = payload.questions.filter((q) => safeBankIds.has(q.bankId))
  let skipped = payload.skipped + (payload.banks.length - safeBanks.length)

  if (payload.sets.length === 0 && safeBanks.length === 0) {
    return { ok: false, error: t.backup.emptyLibrary, issues: payload.issues }
  }

  await db.transaction('rw', db.tables, async () => {
    await db.folders.bulkPut(payload.folders)
    const folderIds = new Set(await db.folders.toCollection().primaryKeys())
    // A folder that is nowhere to be found would hide the set from "no folder".
    const filed = <T extends { folderId?: string }>(row: T): T =>
      row.folderId && !folderIds.has(row.folderId) ? { ...row, folderId: undefined } : row

    await db.sets.bulkPut(payload.sets.map(filed))
    await db.progress.bulkPut(payload.progress)
    await db.modeStats.bulkPut(payload.modeStats)

    if (safeBanks.length > 0) {
      const count = new Map<string, number>()
      const validQKeys = new Set<string>()
      for (const q of ofBanks) {
        count.set(q.bankId, (count.get(q.bankId) ?? 0) + 1)
        validQKeys.add(`${q.bankId}\0${q.id}`)
      }
      const ids = [...safeBankIds]
      const onDevice = await db.questionBanks.bulkGet(ids)
      await db.questions.where('bankId').anyOf(ids).delete()
      // Remove orphan questionProgress rows for questions that no longer exist in the replaced bank.
      const existingProgress = await db.questionProgress.where('bankId').anyOf(ids).toArray()
      const orphanProgressKeys = existingProgress
        .filter((p) => !validQKeys.has(`${p.bankId}\0${p.questionId}`))
        .map((p) => [p.bankId, p.questionId] as [string, string])
      if (orphanProgressKeys.length > 0) {
        await db.questionProgress.bulkDelete(orphanProgressKeys as never)
      }

      await db.questionBanks.bulkPut(
        safeBanks.map((bank, i) => ({
          ...filed(bank),
          questionCount: count.get(bank.id) ?? 0,
          revision: Math.max(bank.revision, (onDevice[i]?.revision ?? 0) + (onDevice[i] ? 1 : 0)),
        })),
      )
      await db.questions.bulkPut(ofBanks)
    }

    // Rows about a bank that is not in safeBankIds could never be seen or deleted.
    const owned = <T extends { bankId: string }>(rows: T[]): T[] => {
      const kept = rows.filter((row) => safeBankIds.has(row.bankId))
      skipped += rows.length - kept.length
      return kept
    }
    await db.examAttempts.bulkPut(owned(payload.attempts))

    const validQKeys = new Set(ofBanks.map((q) => `${q.bankId}\0${q.id}`))
    const newerProgress: QuestionProgress[] = []
    for (const row of owned(payload.answered)) {
      if (!validQKeys.has(`${row.bankId}\0${row.questionId}`)) {
        skipped++
        continue
      }
      const local = await db.questionProgress.get([row.bankId, row.questionId] as never)
      if (!local || row.lastAnsweredAt >= local.lastAnsweredAt) newerProgress.push(row)
    }
    await db.questionProgress.bulkPut(newerProgress)

    for (const row of owned(payload.sessions)) {
      const local = await db.examSessions.get(row.id)
      if (local && (local.status === 'submitted' || local.revision >= row.revision)) continue
      if (row.status === 'in_progress') {
        const done = await db.examAttempts
          .where('bankId')
          .equals(row.bankId)
          .filter((a) => a.mode === row.mode && a.startedAt === row.startedAt)
          .count()
        const active = await db.examSessions
          .where('bankId')
          .equals(row.bankId)
          .filter((s) => s.id !== row.id && s.mode === row.mode && s.status === 'in_progress')
          .count()
        if (done > 0 || active > 0) continue
      }
      await db.examSessions.put(row)
    }

    if (Object.keys(payload.settings).length > 0) {
      const local = await db.settings.get('singleton')
      await db.settings.put({ ...DEFAULT_SETTINGS, ...local, ...payload.settings, id: 'singleton' })
    }
  })

  return {
    ok: true,
    sets: payload.sets.length,
    ...(safeBanks.length > 0 ? { banks: safeBanks.length } : {}),
    ...(skipped > 0 ? { skipped } : {}),
    kind: 'library',
  }
}

export async function wipeLibrary(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.sets,
      db.folders,
      db.progress,
      db.modeStats,
      db.questionBanks,
      db.questions,
      db.examSessions,
      db.examAttempts,
      db.questionProgress,
    ],
    async () => {
      await Promise.all([
        db.sets.clear(),
        db.folders.clear(),
        db.progress.clear(),
        db.modeStats.clear(),
        db.questionBanks.clear(),
        db.questions.clear(),
        db.examSessions.clear(),
        db.examAttempts.clear(),
        db.questionProgress.clear(),
      ])
    },
  )
  clearPlaces()
  clearTabData()
}
