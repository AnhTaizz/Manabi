import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../lib/db'
import { wipeLibrary } from '../lib/backup'
import { saveQuestionBankWithQuestions, upsertQuestion } from './questionBanks'
import { selectExamQuestions } from '../lib/examEngine'
import {
  createExamSession,
  getExamSession,
  saveExamSession,
  submitExamSession,
} from './examSessions'

beforeEach(async () => {
  await wipeLibrary()
})

describe('examSessions autosave, idempotent submit & multi-tab conflict', () => {
  it('prevents duplicate attempts on double-submit and preserves snapshot after bank edit', async () => {
    const bank = await saveQuestionBankWithQuestions(
      { id: 'b1', title: 'Test Bank' },
      [
        {
          id: 'q1',
          originalIndex: 1,
          type: 'single_choice',
          prompt: 'Original prompt',
          options: [
            { id: 'opt-0', content: 'A' },
            { id: 'opt-1', content: 'B' },
          ],
          correctOptionIds: ['opt-1'],
        },
      ],
    )
    const qs = await db.questions.where('bankId').equals('b1').toArray()
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })

    const session = await createExamSession({
      bank,
      mode: 'exam',
      questions: snapshots,
      showExplanation: false,
      durationMinutes: 15,
    })

    const saved = await saveExamSession({ ...session, answers: { q1: ['opt-1'] } })
    expect(saved.ok).toBe(true)

    // Edit the underlying bank question while exam is active
    await upsertQuestion('b1', {
      id: 'q1',
      originalIndex: 1,
      type: 'single_choice',
      prompt: 'Modified prompt',
      options: [
        { id: 'opt-0', content: 'A' },
        { id: 'opt-1', content: 'B' },
      ],
      correctOptionIds: ['opt-0'],
    })

    // Double submit must produce exactly ONE attempt with the original snapshot
    const [a1, a2] = await Promise.all([
      submitExamSession(session.id),
      submitExamSession(session.id),
    ])
    expect(a1.id).toBe(a2.id)
    expect(a1.correct).toBe(1)
    expect(a1.questions[0].prompt).toBe('Original prompt')
    expect(await db.examAttempts.count()).toBe(1)
    expect((await db.questionProgress.get(['b1', 'q1'] as never))?.attempts).toBe(1)
  })

  it('detects multi-tab revision conflict without silently overwriting', async () => {
    const bank = await saveQuestionBankWithQuestions(
      { id: 'b2', title: 'Conflict Bank' },
      [
        {
          id: 'q1',
          originalIndex: 1,
          type: 'single_choice',
          prompt: 'Q1',
          options: [
            { id: 'opt-0', content: 'A' },
            { id: 'opt-1', content: 'B' },
          ],
          correctOptionIds: ['opt-0'],
        },
      ],
    )
    const qs = await db.questions.where('bankId').equals('b2').toArray()
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    const session = await createExamSession({
      bank,
      mode: 'practice',
      questions: snapshots,
      showExplanation: true,
    })

    // Simulate another tab advancing revision in IndexedDB
    const stored = (await getExamSession(session.id))!
    await db.examSessions.put({
      ...stored,
      revision: stored.revision + 2,
      tabId: 'other-tab-id',
      answers: { q1: ['opt-1'] },
    })

    const res = await saveExamSession({ ...session, answers: { q1: ['opt-0'] } })
    expect(res.ok).toBe(false)
    if (!res.ok && res.conflict) {
      expect(res.remote.answers.q1).toEqual(['opt-1'])
    } else {
      throw new Error('Expected conflict')
    }
  })
})
