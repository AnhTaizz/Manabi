import { db } from '../lib/db'
import { newId } from '../lib/id'
import { nextQuestionReview, nextStreak } from '../lib/review'
import { gradeExamSession } from '../lib/examEngine'
import { scheduleBackup } from '../lib/folderBackup'
import type {
  ExamAttempt,
  ExamMode,
  ExamQuestionSnapshot,
  ExamSession,
  Question,
  QuestionBank,
  QuestionBankId,
  QuestionOption,
  QuestionProgress,
} from '../lib/questionSchema'

/** Stable per-tab identifier for multi-tab conflict detection. */
export const TAB_ID = newId()

const SYNC_CHANNEL = 'manabi-exam-sync'

/** Says that a session changed, ended or was replaced. The reader looks up what is stored. */
export interface SessionSyncMessage {
  sessionId: string
  tabId: string
  revision: number
}

function broadcastSessionUpdate(msg: SessionSyncMessage): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL)
      ch.postMessage(msg)
      ch.close()
    }
  } catch {
    // Ignore when BroadcastChannel is unavailable (e.g. jsdom).
  }
}

export function subscribeSessionSync(
  sessionId: string,
  onRemoteUpdate: (msg: SessionSyncMessage) => void,
): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL)
    const handler = (e: MessageEvent<SessionSyncMessage>) => {
      const data = e.data
      if (data && data.sessionId === sessionId && data.tabId !== TAB_ID) {
        onRemoteUpdate(data)
      }
    }
    ch.addEventListener('message', handler)
    return () => {
      ch.removeEventListener('message', handler)
      ch.close()
    }
  } catch {
    return () => {}
  }
}

/** The bank was deleted, or the session was cancelled or replaced, elsewhere. */
export class SessionGoneError extends Error {
  constructor() {
    super('The exam session no longer exists')
    this.name = 'SessionGoneError'
  }
}

/** The stored session has answers from another tab that this one has not seen. */
export class SessionConflictError extends Error {
  remote: ExamSession
  constructor(remote: ExamSession) {
    super('The exam session was changed in another tab')
    this.name = 'SessionConflictError'
    this.remote = remote
  }
}

/** Unfinished work that starting again would delete. */
export class ActiveSessionError extends Error {
  active: ExamSession
  constructor(active: ExamSession) {
    super('There is already an unfinished session')
    this.name = 'ActiveSessionError'
    this.active = active
  }
}

/** Maximum IndexedDB write lag tolerated for an action that was legitimately stamped before deadlineAt. */
const MAX_PREDEADLINE_LAG_MS = 10_000

export function isPastDeadline(session: Pick<ExamSession, 'deadlineAt'>, now = Date.now()): boolean {
  return typeof session.deadlineAt === 'number' && now >= session.deadlineAt
}

function samePicked(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const aa = a ?? []
  const bb = b ?? []
  return aa.length === bb.length && aa.every((v, i) => v === bb[i])
}

function validPreDeadlineTs(ts: unknown, deadline: number | null): number | undefined {
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return undefined
  if (deadline != null && ts >= deadline) return undefined
  return ts
}

/**
 * Consistently merges `local` and `stored` answers + timestamps while enforcing R02
 * deadline rules and preserving intentional cleared answers (`[]` with a newer pre-deadline
 * timestamp). Never resurrects an older answer when the latest valid action is clearing all.
 */
function mergeSessionAnswers(
  local: ExamSession,
  stored: ExamSession,
  now: number,
  mode: 'replace' | 'merge',
): { answers: ExamSession['answers']; answerTimestamps?: Record<string, number> } {
  const deadline = stored.deadlineAt ?? null
  const pastDeadline = deadline != null && now >= deadline
  const allQids = new Set<string>([
    ...Object.keys(stored.answers),
    ...Object.keys(stored.answerTimestamps ?? {}),
    ...Object.keys(local.answers),
    ...Object.keys(local.answerTimestamps ?? {}),
  ])

  const answers: ExamSession['answers'] = {}
  const timestamps: Record<string, number> = {}

  for (const qid of allQids) {
    const storedPicked = stored.answers[qid] ?? []
    const storedTs = validPreDeadlineTs(stored.answerTimestamps?.[qid], deadline)
    const storedTouched = storedTs !== undefined || storedPicked.length > 0

    const localPicked = local.answers[qid] ?? []
    const localTs = validPreDeadlineTs(local.answerTimestamps?.[qid], deadline)

    if (mode === 'replace') {
      if (!pastDeadline) {
        if (localPicked.length > 0 || localTs !== undefined) {
          answers[qid] = localPicked
          if (localTs !== undefined) timestamps[qid] = localTs
        }
      } else if (!samePicked(localPicked, storedPicked) && localTs !== undefined) {
        answers[qid] = localPicked
        timestamps[qid] = localTs
      } else if (storedTouched) {
        answers[qid] = storedPicked
        if (storedTs !== undefined) timestamps[qid] = storedTs
      }
      continue
    }

    // mode === 'merge' (local.revision < stored.revision)
    const localEligible = pastDeadline
      ? localTs !== undefined
      : localTs !== undefined || localPicked.length > 0

    if (!localEligible && !storedTouched) continue
    if (localEligible && !storedTouched) {
      answers[qid] = localPicked
      if (localTs !== undefined) timestamps[qid] = localTs
    } else if (!localEligible && storedTouched) {
      answers[qid] = storedPicked
      if (storedTs !== undefined) timestamps[qid] = storedTs
    } else if (localTs !== undefined && storedTs !== undefined) {
      if (localTs > storedTs) {
        answers[qid] = localPicked
        timestamps[qid] = localTs
      } else {
        // storedTs >= localTs (including equal timestamps -> higher-revision stored wins)
        answers[qid] = storedPicked
        timestamps[qid] = storedTs
      }
    } else if (localTs !== undefined && storedTs === undefined) {
      answers[qid] = localPicked
      timestamps[qid] = localTs
    } else {
      // Legacy session without local timestamp: stored (higher revision) wins
      answers[qid] = storedPicked
      if (storedTs !== undefined) timestamps[qid] = storedTs
    }
  }

  return {
    answers,
    ...(Object.keys(timestamps).length > 0 ? { answerTimestamps: timestamps } : {}),
  }
}

/**
 * Starts a session. Throws ActiveSessionError rather than dropping an unfinished
 * one of the same bank and mode, unless the user has agreed to replace it.
 */
export async function createExamSession(
  params: {
    bank: QuestionBank
    mode: ExamMode
    questions: ExamQuestionSnapshot[]
    showExplanation: boolean
    durationMinutes?: number | null
  },
  options?: { replace?: boolean },
): Promise<ExamSession> {
  const durationMinutes =
    params.durationMinutes && params.durationMinutes > 0 ? params.durationMinutes : null

  const { session, replaced } = await db.transaction(
    'rw',
    [db.questionBanks, db.examSessions, db.questionProgress],
    async () => {
      if (!(await db.questionBanks.get(params.bank.id))) throw new SessionGoneError()
      const existing = await db.examSessions
        .where('bankId')
        .equals(params.bank.id)
        .filter((s) => s.mode === params.mode && s.status === 'in_progress')
        .toArray()
      if (existing.length > 0 && !options?.replace) {
        throw new ActiveSessionError(existing.sort((a, b) => b.updatedAt - a.updatedAt)[0])
      }
      const wanted = new Set(params.questions.map((q) => q.questionId))
      const flagged = await db.questionProgress
        .where('bankId')
        .equals(params.bank.id)
        .filter((p) => p.flagged && wanted.has(p.questionId))
        .toArray()
      const flaggedIds = flagged.map((p) => p.questionId)
      const now = Date.now()
      const created: ExamSession = {
        id: newId(),
        bankId: params.bank.id,
        bankTitle: params.bank.title,
        bankRevision: params.bank.revision,
        mode: params.mode,
        status: 'in_progress',
        questions: params.questions,
        answers: {},
        checkedIds: [],
        flaggedIds,
        initialFlaggedIds: flaggedIds,
        currentIndex: 0,
        showExplanation: params.showExplanation,
        startedAt: now,
        durationMinutes,
        deadlineAt: durationMinutes ? now + durationMinutes * 60_000 : null,
        updatedAt: now,
        revision: 1,
        tabId: TAB_ID,
      }
      const ids = existing.map((s) => s.id)
      await db.examSessions.bulkDelete(ids)
      await db.examSessions.put(created)
      return { session: created, replaced: ids }
    },
  )
  for (const id of replaced) broadcastSessionUpdate({ sessionId: id, tabId: TAB_ID, revision: 0 })
  return session
}

export async function getActiveSessionForBank(
  bankId: QuestionBankId,
  mode?: ExamMode,
): Promise<ExamSession | undefined> {
  const rows = await db.examSessions
    .where('bankId')
    .equals(bankId)
    .filter((s) => s.status === 'in_progress' && (!mode || s.mode === mode))
    .toArray()
  rows.sort((a, b) => b.updatedAt - a.updatedAt)
  return rows[0]
}

export function getExamSession(sessionId: string): Promise<ExamSession | undefined> {
  return db.examSessions.get(sessionId)
}

export type SaveSessionResult =
  | { ok: true; session: ExamSession }
  /** Another tab saved something this one has not seen. */
  | { ok: false; conflict: true; remote: ExamSession }
  /** Nothing may be written any more, not even with `force`. */
  | { ok: false; conflict: false; reason: 'submitted' | 'expired'; remote: ExamSession }
  | { ok: false; conflict: false; reason: 'gone' }

/**
 * Autosaves session state with a revision check, so that the same exam open in
 * two tabs is never overwritten silently. A session that has been submitted,
 * cancelled or run out of time stays that way: a save that arrives late must not
 * bring it back, or it could be submitted and counted twice.
 */
export async function saveExamSession(
  session: ExamSession,
  options?: { force?: boolean; actionAt?: number },
): Promise<SaveSessionResult> {
  const result = await db.transaction('rw', db.examSessions, async (): Promise<SaveSessionResult> => {
    const stored = await db.examSessions.get(session.id)
    if (!stored) return { ok: false, conflict: false, reason: 'gone' }
    if (stored.status === 'submitted') {
      return { ok: false, conflict: false, reason: 'submitted', remote: stored }
    }
    const now = Date.now()
    const effectiveAt =
      typeof options?.actionAt === 'number' && Number.isFinite(options.actionAt)
        ? Math.min(options.actionAt, now)
        : now
    if (stored.deadlineAt != null) {
      if (effectiveAt >= stored.deadlineAt || now >= stored.deadlineAt + MAX_PREDEADLINE_LAG_MS) {
        return { ok: false, conflict: false, reason: 'expired', remote: stored }
      }
    }
    if (!options?.force && stored.revision > session.revision) {
      return { ok: false, conflict: true, remote: stored }
    }
    const merged = mergeSessionAnswers(session, stored, now, 'replace')
    const next: ExamSession = {
      ...session,
      answers: merged.answers,
      answerTimestamps: merged.answerTimestamps,
      // Fixed when the session was made; a stale copy must not move them.
      startedAt: stored.startedAt,
      deadlineAt: stored.deadlineAt,
      revision: Math.max(stored.revision, session.revision) + 1,
      tabId: TAB_ID,
      updatedAt: now,
    }
    await db.examSessions.put(next)
    return { ok: true, session: next }
  })

  if (result.ok) {
    broadcastSessionUpdate({
      sessionId: result.session.id,
      tabId: TAB_ID,
      revision: result.session.revision,
    })
  }
  return result
}

export async function abandonExamSession(sessionId: string): Promise<void> {
  await db.transaction('rw', db.examSessions, async () => {
    // Submitted in another tab meanwhile: that is history now, not a draft.
    const stored = await db.examSessions.get(sessionId)
    if (stored?.status === 'in_progress') await db.examSessions.delete(sessionId)
  })
  broadcastSessionUpdate({ sessionId, tabId: TAB_ID, revision: 0 })
}

/**
 * Whether the bank still asks what was answered. Progress for a question that
 * was deleted, or whose id now belongs to another question, would be wrong.
 */
function isSameQuestion(asked: ExamQuestionSnapshot, now: Question | undefined): boolean {
  if (!now) return false
  if (now.prompt === asked.prompt) return true
  const contents = (options: QuestionOption[]) =>
    JSON.stringify(options.map((o) => [o.id, o.content]).sort())
  return contents(now.options) === contents(asked.options)
}

/**
 * Idempotently submits an exam/practice session in a single atomic transaction.
 * Calling this twice (e.g. double click or timer + manual click race) always
 * returns the same ExamAttempt and never double-counts progress.
 *
 * `local` is what the learner sees. It is graded even if its last save failed.
 * If another tab saved something newer this throws SessionConflictError, except
 * when time is up (`merge`): then nobody is there to choose, so stored answers
 * stand and answers only this tab has are added.
 */
export async function submitExamSession(
  sessionId: string,
  options?: { local?: ExamSession; merge?: boolean },
): Promise<ExamAttempt> {
  const attempt = await db.transaction(
    'rw',
    [db.examSessions, db.examAttempts, db.questionProgress, db.questions],
    async () => {
      const stored = await db.examSessions.get(sessionId)
      if (!stored) throw new SessionGoneError()

      if (stored.status === 'submitted' && stored.attemptId) {
        const existingAttempt = await db.examAttempts.get(stored.attemptId)
        if (existingAttempt) return existingAttempt
      }

      const now = Date.now()
      const local = options?.local
      let session = stored
      if (local && local.revision >= stored.revision) {
        const merged = mergeSessionAnswers(local, stored, now, 'replace')
        session = {
          ...stored,
          answers: merged.answers,
          answerTimestamps: merged.answerTimestamps,
          checkedIds: local.checkedIds,
          flaggedIds: local.flaggedIds,
        }
      } else if (local) {
        if (!options?.merge) throw new SessionConflictError(stored)
        const merged = mergeSessionAnswers(local, stored, now, 'merge')
        session = {
          ...stored,
          answers: merged.answers,
          answerTimestamps: merged.answerTimestamps,
        }
      }

      // An exam reopened days after its deadline still ended at the deadline.
      const completedAt = Math.min(now, session.deadlineAt ?? now)
      const graded = gradeExamSession(session)
      const attemptId = newId()
      const attempt: ExamAttempt = {
        id: attemptId,
        bankId: session.bankId,
        bankTitle: session.bankTitle,
        mode: session.mode,
        startedAt: session.startedAt,
        completedAt,
        durationMs: Math.max(0, completedAt - session.startedAt),
        total: graded.total,
        correct: graded.correct,
        wrong: graded.wrong,
        unanswered: graded.unanswered,
        rawScore10: graded.rawScore10,
        accuracyPercent: graded.accuracyPercent,
        questions: session.questions,
        answers: session.answers,
        flaggedIds: session.flaggedIds,
      }

      await db.examAttempts.put(attempt)

      const flaggedSet = new Set(session.flaggedIds)
      const flaggedAtStart = new Set(session.initialFlaggedIds ?? [])
      const keys = session.questions.map((q) => [session.bankId, q.questionId])
      const current = await db.questions.bulkGet(keys as never)
      const previous = await db.questionProgress.bulkGet(keys as never)
      const progress: QuestionProgress[] = []
      session.questions.forEach((q, i) => {
        if (!isSameQuestion(q, current[i])) return
        const res = graded.perQuestion[q.questionId]
        const prev = previous[i]
        const streak = nextStreak(prev, res)
        const review = nextQuestionReview(prev, res, completedAt)
        progress.push({
          bankId: session.bankId,
          questionId: q.questionId,
          attempts: (prev?.attempts ?? 0) + (res === 'unanswered' ? 0 : 1),
          correctCount: (prev?.correctCount ?? 0) + (res === 'correct' ? 1 : 0),
          incorrectCount: (prev?.incorrectCount ?? 0) + (res === 'wrong' ? 1 : 0),
          ...(streak === undefined ? {} : { correctStreak: streak }),
          ...(review ? { review } : {}),
          status:
            res === 'correct'
              ? 'correct'
              : res === 'wrong'
                ? 'wrong'
                : (prev?.status ?? 'unseen'),
          // Cleared only by someone who saw it set.
          flagged:
            flaggedSet.has(q.questionId) ||
            (!flaggedAtStart.has(q.questionId) && (prev?.flagged ?? false)),
          lastAnsweredAt: res === 'unanswered' ? (prev?.lastAnsweredAt ?? 0) : completedAt,
        })
      })
      await db.questionProgress.bulkPut(progress)

      await db.examSessions.put({
        ...session,
        status: 'submitted',
        attemptId,
        updatedAt: now,
        revision: session.revision + 1,
        tabId: TAB_ID,
      })

      return attempt
    },
  )
  broadcastSessionUpdate({ sessionId, tabId: TAB_ID, revision: 0 })
  scheduleBackup()
  return attempt
}
