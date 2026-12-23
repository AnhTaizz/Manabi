import { db } from '../lib/db'
import { newId } from '../lib/id'
import { gradeExamSession } from '../lib/examEngine'
import type {
  ExamAttempt,
  ExamMode,
  ExamQuestionSnapshot,
  ExamSession,
  QuestionBank,
  QuestionBankId,
  QuestionProgress,
} from '../lib/questionSchema'

/** Stable per-tab identifier for multi-tab conflict detection. */
export const TAB_ID = newId()

const SYNC_CHANNEL = 'manabi-exam-sync'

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

export async function createExamSession(params: {
  bank: QuestionBank
  mode: ExamMode
  questions: ExamQuestionSnapshot[]
  showExplanation: boolean
  durationMinutes?: number | null
}): Promise<ExamSession> {
  const now = Date.now()
  const durationMinutes =
    params.durationMinutes && params.durationMinutes > 0 ? params.durationMinutes : null
  const session: ExamSession = {
    id: newId(),
    bankId: params.bank.id,
    bankTitle: params.bank.title,
    bankRevision: params.bank.revision,
    mode: params.mode,
    status: 'in_progress',
    questions: params.questions,
    answers: {},
    checkedIds: [],
    flaggedIds: [],
    currentIndex: 0,
    showExplanation: params.showExplanation,
    startedAt: now,
    durationMinutes,
    deadlineAt: durationMinutes ? now + durationMinutes * 60_000 : null,
    updatedAt: now,
    revision: 1,
    tabId: TAB_ID,
  }

  // Replace any previous in-progress session for the same bank + mode
  await db.transaction('rw', db.examSessions, async () => {
    const existing = await db.examSessions
      .where('bankId')
      .equals(params.bank.id)
      .filter((s) => s.mode === params.mode && s.status === 'in_progress')
      .toArray()
    if (existing.length > 0) {
      await db.examSessions.bulkDelete(existing.map((s) => s.id))
    }
    await db.examSessions.put(session)
  })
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
  | { ok: false; conflict: true; remote: ExamSession }

/**
 * Autosaves session state with optimistic revision check to prevent silent
 * overwrites when the same exam is open in two browser tabs.
 */
export async function saveExamSession(
  session: ExamSession,
  options?: { force?: boolean },
): Promise<SaveSessionResult> {
  const result = await db.transaction('rw', db.examSessions, async (): Promise<SaveSessionResult> => {
    const stored = await db.examSessions.get(session.id)
    if (
      !options?.force &&
      stored &&
      stored.revision > session.revision &&
      stored.tabId !== TAB_ID
    ) {
      return { ok: false, conflict: true, remote: stored }
    }
    const nextRevision = Math.max(stored?.revision ?? 0, session.revision) + 1
    const next: ExamSession = {
      ...session,
      revision: nextRevision,
      tabId: TAB_ID,
      updatedAt: Date.now(),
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
  await db.examSessions.delete(sessionId)
}

/**
 * Idempotently submits an exam/practice session in a single atomic transaction.
 * Calling this twice (e.g. double click or timer + manual click race) always
 * returns the same ExamAttempt and never double-counts progress.
 */
export async function submitExamSession(sessionId: string): Promise<ExamAttempt> {
  return db.transaction(
    'rw',
    [db.examSessions, db.examAttempts, db.questionProgress],
    async () => {
      const session = await db.examSessions.get(sessionId)
      if (!session) throw new Error(`ExamSession ${sessionId} not found`)

      if (session.status === 'submitted' && session.attemptId) {
        const existingAttempt = await db.examAttempts.get(session.attemptId)
        if (existingAttempt) return existingAttempt
      }

      const now = Date.now()
      const graded = gradeExamSession(session)
      const attemptId = newId()
      const attempt: ExamAttempt = {
        id: attemptId,
        bankId: session.bankId,
        bankTitle: session.bankTitle,
        mode: session.mode,
        startedAt: session.startedAt,
        completedAt: now,
        durationMs: Math.max(0, now - session.startedAt),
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
      for (const q of session.questions) {
        const res = graded.perQuestion[q.questionId]
        const prev = await db.questionProgress.get([session.bankId, q.questionId] as never)
        const nextProgress: QuestionProgress = {
          bankId: session.bankId,
          questionId: q.questionId,
          attempts: (prev?.attempts ?? 0) + (res === 'unanswered' ? 0 : 1),
          correctCount: (prev?.correctCount ?? 0) + (res === 'correct' ? 1 : 0),
          incorrectCount: (prev?.incorrectCount ?? 0) + (res === 'wrong' ? 1 : 0),
          status:
            res === 'correct'
              ? 'correct'
              : res === 'wrong'
                ? 'wrong'
                : (prev?.status ?? 'unseen'),
          flagged: flaggedSet.has(q.questionId) ? true : (prev?.flagged ?? false),
          lastAnsweredAt: res === 'unanswered' ? (prev?.lastAnsweredAt ?? 0) : now,
        }
        await db.questionProgress.put(nextProgress)
      }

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
}
