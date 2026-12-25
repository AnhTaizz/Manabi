import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { db } from '../lib/db'
import { exportLibrary, importBackup, inspectBackup, wipeLibrary } from '../lib/backup'
import { saveQuestionBankWithQuestions, listBankQuestions } from './questionBanks'
import { createExamSession, submitExamSession } from './examSessions'
import { selectExamQuestions } from '../lib/examEngine'
import SettingsPage from '../routes/Settings'
import { useSettings } from './useSettings'
import type { Question } from '../lib/questionSchema'

beforeEach(async () => {
  await wipeLibrary()
  useSettings.setState({ loaded: true })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function makeQuestions(_bankId: string, count: number): Array<Omit<Question, 'bankId'>> {
  return Array.from({ length: count }, (_, i) => ({
    id: `q${i + 1}`,
    originalIndex: i + 1,
    type: i === 1 ? 'multiple_choice' : 'single_choice',
    prompt: `Q${i + 1}`,
    options: [
      { id: 'A', content: 'Opt A' },
      { id: 'B', content: 'Opt B' },
    ],
    correctOptionIds: i === 1 ? ['A', 'B'] : ['A'],
  }))
}

async function seedSession(deadlineAt: number | null = 1000, bankId = 'b-co') {
  const bank = await saveQuestionBankWithQuestions(
    { id: bankId, title: 'Closeout Bank' },
    makeQuestions(bankId, 3),
  )
  const qs = await listBankQuestions(bankId)
  const { snapshots } = selectExamQuestions(qs, new Map(), {
    scope: 'all',
    shuffleQuestions: false,
    shuffleOptions: false,
  })
  const created = await createExamSession({
    bank,
    mode: 'exam',
    questions: snapshots,
    showExplanation: false,
    durationMinutes: deadlineAt ? 1 : null,
  })
  const base = { ...created, startedAt: 0, deadlineAt, revision: 2 }
  await db.examSessions.put(base)
  return base
}

describe('CLOSE-01: multi-tab cleared-answer merge', () => {
  it('Example 1: stored ["A"]@800 vs local []@900 (deadline=1000, now=1001) -> [] and timestamp 900', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1001)
    const base = await seedSession(1000)
    await db.examSessions.put({
      ...base,
      revision: 3,
      answers: { q1: ['A'] },
      answerTimestamps: { q1: 800 },
    })

    const local = {
      ...base,
      revision: 2,
      answers: { q1: [] },
      answerTimestamps: { q1: 900 },
    }
    const attempt = await submitExamSession(base.id, { local, merge: true })
    expect(attempt.answers.q1 ?? []).toEqual([])
    expect(attempt.unanswered).toBe(3)
    const finalSession = await db.examSessions.get(base.id)
    expect(finalSession?.answerTimestamps?.q1).toBe(900)
  })

  it('Example 2: stored []@900 vs local ["A"]@800 (deadline=1000, now=1001) -> [] and timestamp 900', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1001)
    const base = await seedSession(1000)
    await db.examSessions.put({
      ...base,
      revision: 3,
      answers: { q1: [] },
      answerTimestamps: { q1: 900 },
    })

    const local = {
      ...base,
      revision: 2,
      answers: { q1: ['A'] },
      answerTimestamps: { q1: 800 },
    }
    const attempt = await submitExamSession(base.id, { local, merge: true })
    expect(attempt.answers.q1 ?? []).toEqual([])
    expect(attempt.unanswered).toBe(3)
    const finalSession = await db.examSessions.get(base.id)
    expect(finalSession?.answerTimestamps?.q1).toBe(900)
  })

  it('handles select->clear, multi-select->clear all, clear->reselect, two tabs different/same questions, equal timestamps', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1001)
    const base = await seedSession(1000)
    await db.examSessions.put({
      ...base,
      revision: 4,
      answers: { q1: ['A'], q2: ['A', 'B'], q3: ['B'] },
      answerTimestamps: { q1: 700, q2: 800, q3: 850 },
    })

    // Tab B: cleared q2 (A&B -> []) at 900, re-selected q1 to ['B'] at 910, equal ts on q3 (850 -> stored wins)
    const local = {
      ...base,
      revision: 2,
      answers: { q1: ['B'], q2: [], q3: ['A'] },
      answerTimestamps: { q1: 910, q2: 900, q3: 850 },
    }
    const attempt = await submitExamSession(base.id, { local, merge: true })
    expect(attempt.answers.q1).toEqual(['B'])
    expect(attempt.answers.q2 ?? []).toEqual([])
    expect(attempt.answers.q3).toEqual(['B']) // equal timestamp -> stored wins
  })

  it('rejects clearing an answer AFTER deadline (preserves R02) and handles legacy sessions without answerTimestamps', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1050)
    const base = await seedSession(1000)
    await db.examSessions.put({
      ...base,
      revision: 3,
      answers: { q1: ['A'] },
      answerTimestamps: { q1: 800 },
    })

    // Post-deadline clear at 1050 MUST be ignored -> stored ['A'] stays!
    const localPostClear = {
      ...base,
      revision: 2,
      answers: { q1: [] },
      answerTimestamps: { q1: 1050 },
    }
    const attempt = await submitExamSession(base.id, { local: localPostClear, merge: true })
    expect(attempt.answers.q1).toEqual(['A'])
    expect(attempt.correct).toBe(1)

    // Legacy session without answerTimestamps (before deadline)
    vi.spyOn(Date, 'now').mockReturnValue(500)
    const legacy = await seedSession(1000, 'b-co-legacy')
    await db.examSessions.put({
      ...legacy,
      revision: 3,
      answers: { q1: ['A'] },
      answerTimestamps: undefined,
    })
    const legacyLocal = {
      ...legacy,
      revision: 2,
      answers: { q1: ['B'], q2: ['A', 'B'] },
      answerTimestamps: undefined,
    }
    const legacyAttempt = await submitExamSession(legacy.id, { local: legacyLocal, merge: true })
    expect(legacyAttempt.answers.q1).toEqual(['A']) // stored wins overlap
    expect(legacyAttempt.answers.q2).toEqual(['A', 'B']) // untouched q2 from local preserved
  })
})

// Both tests seed 500 rows into the in-memory IndexedDB, and one waits up to 5 s inside:
// the default 5 s for a whole test leaves no room on a busy machine.
const SEEDED_TEST_MS = 20_000

describe('CLOSE-02: partial restore impact inspection, confirmation modal & atomic rollback', () => {
  async function seedClose02Scenario() {
    await saveQuestionBankWithQuestions({ id: 'bank-A', title: 'Ngân hàng A' }, makeQuestions('bank-A', 100))
    await saveQuestionBankWithQuestions({ id: 'bank-B', title: 'Ngân hàng B' }, makeQuestions('bank-B', 200))
    await db.sets.put({
      id: 'set-1',
      title: 'Bộ thẻ S1',
      description: '',
      terms: [
        { id: 't1', term: 'one', definition: 'một', starred: false },
        { id: 't2', term: 'two', definition: 'hai', starred: false },
        { id: 't3', term: 'three', definition: 'ba', starred: false },
        { id: 't4', term: 'four', definition: 'bốn', starred: false },
      ],
      termLang: 'en-US',
      defLang: 'vi-VN',
      createdAt: 100,
      updatedAt: 500,
    })

    // Build backup: Bank A damaged (declared 100, 0 questions), Bank B valid (50q), Set S1 older (2 terms)
    const backup = {
      format: 'openquiz-library',
      version: 2,
      exportedAt: 200,
      sets: [
        {
          id: 'set-1',
          title: 'Bộ thẻ S1',
          description: '',
          terms: [
            { id: 't1', term: 'one', definition: 'một', starred: false },
            { id: 't2', term: 'two', definition: 'hai', starred: false },
          ],
          termLang: 'en-US',
          defLang: 'vi-VN',
          createdAt: 100,
          updatedAt: 100,
        },
      ],
      folders: [],
      progress: [],
      modeStats: [],
      questionBanks: [
        {
          id: 'bank-A',
          title: 'Ngân hàng A',
          description: '',
          tags: [],
          createdAt: 1,
          updatedAt: 2,
          schemaVersion: 1,
          revision: 1,
          questionCount: 100,
        },
        {
          id: 'bank-B',
          title: 'Ngân hàng B',
          description: '',
          tags: [],
          createdAt: 1,
          updatedAt: 2,
          schemaVersion: 1,
          revision: 1,
          questionCount: 50,
        },
      ],
      questions: makeQuestions('bank-B', 50).map((q) => ({ ...q, bankId: 'bank-B' })),
      examAttempts: [],
      questionProgress: [],
      examSessions: [],
    }
    return JSON.stringify(backup)
  }

  it('computes partialImpact via inspectBackup and rolls back atomically on transaction failure', async () => {
    const json = await seedClose02Scenario()
    const inspection = await inspectBackup(json)
    expect(inspection.ok).toBe(false)
    if (!inspection.ok) {
      expect(inspection.canPartialRecover).toBe(true)
      expect(inspection.partialImpact?.skippedBanks).toEqual(['Ngân hàng A'])
      expect(inspection.partialImpact?.replacingBanks).toHaveLength(1)
      expect(inspection.partialImpact?.replacingBanks[0]).toMatchObject({
        id: 'bank-B',
        existingCount: 200,
        incomingCount: 50,
      })
      expect(inspection.partialImpact?.replacingSets).toBe(1)
      expect(inspection.partialImpact?.replacingSetDetails[0].isOlder).toBe(true)
    }

    // Transaction failure during partial restore must roll back completely
    const spy = vi.spyOn(db.questions, 'bulkPut').mockRejectedValueOnce(new Error('DiskFull'))
    const failRes = await importBackup(json, { allowPartial: true })
    spy.mockRestore()
    expect(failRes.ok).toBe(false)
    expect(await listBankQuestions('bank-A')).toHaveLength(100)
    expect(await listBankQuestions('bank-B')).toHaveLength(200)
    expect((await db.sets.get('set-1'))?.terms).toHaveLength(4)
  }, SEEDED_TEST_MS)

  it('Settings UI requires confirmation before partial restore overwrites Bank B & Set S1, keeping Bank A untouched', async () => {
    const user = userEvent.setup()
    const json = await seedClose02Scenario()
    const file = new File([json], 'partial-backup.json', { type: 'application/json' })

    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )

    await user.upload(screen.getByLabelText(/tệp sao lưu/i, { selector: 'input' }), file)
    const partialBtn = await screen.findByRole('button', { name: 'Chỉ khôi phục phần hợp lệ' })
    await user.click(partialBtn)

    // Confirmation modal MUST appear showing skipped Bank A, Bank B 200 -> 50, and older Set S1
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toContain('Ngân hàng A')
    expect(dialog.textContent).toContain('200 câu')
    expect(dialog.textContent).toContain('50 câu')
    expect(dialog.textContent).toContain('cũ hơn bản hiện tại trên máy')

    // Cancel must leave 100% of DB untouched
    await user.click(screen.getByRole('button', { name: /hủy/i }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await listBankQuestions('bank-A')).toHaveLength(100)
    expect(await listBankQuestions('bank-B')).toHaveLength(200)
    expect((await db.sets.get('set-1'))?.terms).toHaveLength(4)

    // Re-click and Confirm -> Bank A stays 100q, Bank B becomes 50q, Set S1 becomes 2 terms
    await user.click(screen.getByRole('button', { name: 'Chỉ khôi phục phần hợp lệ' }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Khôi phục và thay thế' }))

    await waitFor(
      async () => {
        expect(await listBankQuestions('bank-B')).toHaveLength(50)
      },
      { timeout: 5000 },
    )
    expect(await listBankQuestions('bank-A')).toHaveLength(100)
    expect((await db.sets.get('set-1'))?.terms).toHaveLength(2)
    // Verify exportLibrary still works cleanly after partial restore
    expect((await exportLibrary()).questionBanks).toHaveLength(2)
  }, SEEDED_TEST_MS)
})
