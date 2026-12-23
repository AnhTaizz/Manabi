import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../lib/db'
import { exportLibrary, importBackup, wipeLibrary } from '../lib/backup'
import {
  BankExistsError,
  deleteQuestion,
  deleteQuestionBank,
  listBankProgress,
  listBankQuestions,
  saveQuestionBankWithQuestions,
  upsertQuestion,
} from './questionBanks'
import {
  ActiveSessionError,
  createExamSession,
  getExamSession,
  saveExamSession,
  submitExamSession,
} from './examSessions'
import { selectExamQuestions } from '../lib/examEngine'
import type { Question } from '../lib/questionSchema'

function makeQ(id: string, idx: number, correct = 'opt-0'): Omit<Question, 'bankId'> {
  return {
    id,
    originalIndex: idx,
    type: 'single_choice',
    prompt: `Prompt ${id}`,
    options: [
      { id: 'opt-0', content: 'Right' },
      { id: 'opt-1', content: 'Wrong' },
    ],
    correctOptionIds: [correct],
  }
}

beforeEach(async () => {
  await wipeLibrary()
})

describe('EX-01..EX-05: session immutability, multi-tab conflict, timer deadline & progress', () => {
  it('submitted session cannot be reopened by normal save or forced save', async () => {
    const bank = await saveQuestionBankWithQuestions({ id: 'b1', title: 'B1' }, [makeQ('q1', 1)])
    const qs = await listBankQuestions('b1')
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    const s = await createExamSession({ bank, mode: 'exam', questions: snapshots, showExplanation: false })
    const attempt = await submitExamSession(s.id, { local: { ...s, answers: { q1: ['opt-0'] } } })
    expect(attempt.correct).toBe(1)

    const lateNormal = await saveExamSession({ ...s, answers: { q1: ['opt-1'] } })
    expect(lateNormal.ok).toBe(false)
    if (!lateNormal.ok && !lateNormal.conflict) expect(lateNormal.reason).toBe('submitted')

    const lateForced = await saveExamSession({ ...s, answers: { q1: ['opt-1'] } }, { force: true })
    expect(lateForced.ok).toBe(false)
    if (!lateForced.ok && !lateForced.conflict) expect(lateForced.reason).toBe('submitted')

    expect((await getExamSession(s.id))?.status).toBe('submitted')
    expect(await db.examAttempts.count()).toBe(1)
  })

  it('detects revision conflict even when another tab is only 1 revision ahead', async () => {
    const bank = await saveQuestionBankWithQuestions({ id: 'b2', title: 'B2' }, [makeQ('q1', 1)])
    const qs = await listBankQuestions('b2')
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    const s = await createExamSession({ bank, mode: 'practice', questions: snapshots, showExplanation: true })
    const savedByOther = await saveExamSession({ ...s, answers: { q1: ['opt-1'] } })
    expect(savedByOther.ok).toBe(true)

    const stale = await saveExamSession({ ...s, answers: { q1: ['opt-0'] } })
    expect(stale.ok).toBe(false)
    if (!stale.ok) expect(stale.conflict).toBe(true)
  })

  it('enforces durationMinutes in minutes, rejects expired saves, and caps durationMs at deadline', async () => {
    const bank = await saveQuestionBankWithQuestions({ id: 'b3', title: 'B3' }, [makeQ('q1', 1)])
    const qs = await listBankQuestions('b3')
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    const s = await createExamSession({
      bank,
      mode: 'exam',
      questions: snapshots,
      showExplanation: false,
      durationMinutes: 1,
    })
    expect(s.deadlineAt! - s.startedAt).toBe(60_000)

    // Simulate reopening 1 hour after start
    const oneHourAgo = Date.now() - 3_600_000
    await db.examSessions.put({
      ...s,
      startedAt: oneHourAgo,
      deadlineAt: oneHourAgo + 60_000,
    })

    const expiredSave = await saveExamSession({ ...s, answers: { q1: ['opt-0'] } })
    expect(expiredSave.ok).toBe(false)
    if (!expiredSave.ok && !expiredSave.conflict) expect(expiredSave.reason).toBe('expired')

    const attempt = await submitExamSession(s.id)
    expect(attempt.durationMs).toBe(60_000)
  })

  it('throws ActiveSessionError instead of silently dropping an unfinished session', async () => {
    const bank = await saveQuestionBankWithQuestions({ id: 'b4', title: 'B4' }, [makeQ('q1', 1)])
    const qs = await listBankQuestions('b4')
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    await createExamSession({ bank, mode: 'practice', questions: snapshots, showExplanation: true })
    await expect(
      createExamSession({ bank, mode: 'practice', questions: snapshots, showExplanation: true }),
    ).rejects.toBeInstanceOf(ActiveSessionError)
  })

  it('tracks attempts, correctCount, incorrectCount and wrong status across multiple attempts', async () => {
    const bank = await saveQuestionBankWithQuestions({ id: 'b5', title: 'B5' }, [makeQ('q1', 1)])
    const qs = await listBankQuestions('b5')
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })

    const s1 = await createExamSession({ bank, mode: 'exam', questions: snapshots, showExplanation: false })
    await submitExamSession(s1.id, { local: { ...s1, answers: { q1: ['opt-1'] } } })
    let p = (await listBankProgress('b5')).get('q1')!
    expect(p.attempts).toBe(1)
    expect(p.incorrectCount).toBe(1)
    expect(p.status).toBe('wrong')

    const s2 = await createExamSession({ bank, mode: 'exam', questions: snapshots, showExplanation: false })
    await submitExamSession(s2.id, { local: { ...s2, answers: { q1: ['opt-0'] } } })
    p = (await listBankProgress('b5')).get('q1')!
    expect(p.attempts).toBe(2)
    expect(p.correctCount).toBe(1)
    expect(p.incorrectCount).toBe(1)
    expect(p.status).toBe('correct')
  })
})

describe('IMP-03, IMP-04 & DB-02..DB-04: bank overwrite, cascade delete, undo & backup safety', () => {
  it('throws BankExistsError without overwrite; overwrite 5->3 leaves 3 questions and prunes stale progress', async () => {
    await saveQuestionBankWithQuestions(
      { id: 'bw', title: 'Bank' },
      [makeQ('q1', 1), makeQ('q2', 2), makeQ('q3', 3), makeQ('q4', 4), makeQ('q5', 5)],
    )
    await db.questionProgress.put({
      bankId: 'bw',
      questionId: 'q5',
      attempts: 1,
      correctCount: 1,
      incorrectCount: 0,
      status: 'correct',
      flagged: false,
      lastAnsweredAt: 100,
    })

    await expect(
      saveQuestionBankWithQuestions({ id: 'bw', title: 'Bank' }, [makeQ('q1', 1)]),
    ).rejects.toBeInstanceOf(BankExistsError)

    await saveQuestionBankWithQuestions(
      { id: 'bw', title: 'Bank' },
      [makeQ('q1', 1), makeQ('q2', 2), makeQ('q3', 3)],
      { overwrite: true },
    )
    expect(await listBankQuestions('bw')).toHaveLength(3)
    expect((await listBankProgress('bw')).has('q5')).toBe(false)
  })

  it('deleteQuestionBank cascades all bank tables and deleteQuestion + undo restores progress', async () => {
    await saveQuestionBankWithQuestions({ id: 'bd', title: 'Del' }, [makeQ('q1', 1), makeQ('q2', 2)])
    await db.questionProgress.put({
      bankId: 'bd',
      questionId: 'q1',
      attempts: 2,
      correctCount: 1,
      incorrectCount: 1,
      status: 'wrong',
      flagged: true,
      lastAnsweredAt: 500,
    })

    const removed = await deleteQuestion('bd', 'q1')
    expect(removed?.progress?.flagged).toBe(true)
    expect((await listBankProgress('bd')).has('q1')).toBe(false)

    const { bankId: _b, ...rest } = removed!.question
    await upsertQuestion('bd', rest, removed!.progress)
    expect((await listBankProgress('bd')).get('q1')?.flagged).toBe(true)

    await deleteQuestionBank('bd')
    expect(await db.questionBanks.count()).toBe(0)
    expect(await db.questions.count()).toBe(0)
    expect(await db.questionProgress.count()).toBe(0)
  })

  it('backup round-trip preserves all bank tables, rejects invalid backups, and never reopens submitted sessions', async () => {
    const bank = await saveQuestionBankWithQuestions({ id: 'bk1', title: 'Backup Bank' }, [makeQ('q1', 1)])
    const qs = await listBankQuestions('bk1')
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    const s = await createExamSession({ bank, mode: 'exam', questions: snapshots, showExplanation: false })
    const oldBackup = JSON.stringify(await exportLibrary())

    // Submit after taking oldBackup
    await submitExamSession(s.id, { local: { ...s, answers: { q1: ['opt-0'] } } })
    const newBackup = JSON.stringify(await exportLibrary())

    // Restoring oldBackup MUST NOT reopen submitted session
    const rOld = await importBackup(oldBackup)
    expect(rOld.ok).toBe(true)
    expect((await getExamSession(s.id))?.status).toBe('submitted')

    // Full round-trip of bank-only backup after wipe
    await wipeLibrary()
    const rNew = await importBackup(newBackup)
    expect(rNew.ok).toBe(true)
    expect(await db.questionBanks.count()).toBe(1)
    expect(await db.questions.count()).toBe(1)
    expect(await db.examAttempts.count()).toBe(1)
    expect(await db.questionProgress.count()).toBe(1)

    // Invalid backups: version 99 (real openquiz-library format), malformed JSON
    const parsedValid = JSON.parse(newBackup)
    const r99 = await importBackup(JSON.stringify({ ...parsedValid, version: 99 }))
    expect(r99.ok).toBe(false)
    if (!r99.ok) expect(r99.error).toContain('phiên bản Manabi mới hơn')
    const rBad = await importBackup('{not-json')
    expect(rBad.ok).toBe(false)
    // Existing data must remain intact
    expect(await db.questionBanks.count()).toBe(1)
  })

  it('rolls back atomically if a write fails mid-restore', async () => {
    await saveQuestionBankWithQuestions({ id: 'keep', title: 'Keep' }, [makeQ('q1', 1)])
    const backup = JSON.stringify(await exportLibrary())

    const spy = vi.spyOn(db.questions, 'bulkPut').mockRejectedValueOnce(new Error('QuotaExceeded'))
    const res = await importBackup(backup)
    spy.mockRestore()
    expect(res.ok).toBe(false)

    expect(await db.questionBanks.count()).toBe(1)
    expect(await db.questions.count()).toBe(1)
  })
})
