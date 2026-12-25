import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from './db'
import { exportLibrary, importBackup, inspectBackup, wipeLibrary } from './backup'
import { t } from '../i18n/vi'
import { saveQuestionBankWithQuestions, listBankQuestions } from '../store/questionBanks'
import { createExamSession, submitExamSession } from '../store/examSessions'
import { selectExamQuestions } from './examEngine'
import type { Question } from './questionSchema'

function makeBankQuestions(count: number, bankId = 'bank-A'): Question[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `q${i + 1}`,
    bankId,
    originalIndex: i + 1,
    type: i % 5 === 0 ? 'multiple_choice' : 'single_choice',
    prompt: `Câu hỏi ${i + 1}: Tính $\\frac{${i + 1}}{2}$?\nDòng 2 Unicode Tiếng Việt 日本語`,
    options: [
      { id: 'opt-0', content: `Đáp án A (${i + 1})` },
      { id: 'opt-1', content: `Đáp án B (${i + 1})` },
      { id: 'opt-2', content: `Đáp án C (${i + 1})` },
    ],
    correctOptionIds: i % 5 === 0 ? ['opt-0', 'opt-1'] : ['opt-0'],
    explanation: `Giải thích câu ${i + 1}`,
    chapter: `Chương ${(i % 3) + 1}`,
    tags: ['tag1'],
  }))
}

async function snapshotAllTables() {
  const [sets, folders, progress, modeStats, settings, questionBanks, questions, examSessions, examAttempts, questionProgress] =
    await Promise.all([
      db.sets.toArray(),
      db.folders.toArray(),
      db.progress.toArray(),
      db.modeStats.toArray(),
      db.settings.toArray(),
      db.questionBanks.toArray(),
      db.questions.toArray(),
      db.examSessions.toArray(),
      db.examAttempts.toArray(),
      db.questionProgress.toArray(),
    ])
  return {
    sets,
    folders,
    progress,
    modeStats,
    settings,
    questionBanks,
    questions,
    examSessions,
    examAttempts,
    questionProgress,
  }
}

beforeEach(async () => {
  await wipeLibrary()
})

describe('R01: non-destructive backup validation across all 10 corrupt/edge fixtures', () => {
  async function seedGoodBankA() {
    const qs = makeBankQuestions(100, 'bank-A').map(({ bankId: _b, ...rest }) => rest)
    const bank = await saveQuestionBankWithQuestions(
      { id: 'bank-A', title: 'Ngân hàng A (100 câu)', subject: 'CNTT', tags: ['core'] },
      qs,
    )
    const storedQs = await listBankQuestions('bank-A')
    const { snapshots } = selectExamQuestions(storedQs, new Map(), {
      scope: 'all',
      count: 5,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    // 1 completed attempt + 1 active session + progress
    const s1 = await createExamSession({ bank, mode: 'exam', questions: snapshots, showExplanation: false })
    await submitExamSession(s1.id, { local: { ...s1, answers: { q1: ['opt-0', 'opt-1'] } } })
    await createExamSession({ bank, mode: 'practice', questions: snapshots, showExplanation: true })
    return bank
  }

  it('rejects all 9 corrupt fixtures without modifying a single row in IndexedDB', async () => {
    await seedGoodBankA()
    const before = await snapshotAllTables()
    const validBackup = await exportLibrary()

    const corruptPayloads: Array<[string, Record<string, unknown>]> = [
      ['1. missing questions property', { ...validBackup, questions: undefined }],
      ['2. questions not an array', { ...validBackup, questions: 'not-an-array' }],
      ['3. questions = null', { ...validBackup, questions: null }],
      ['4. questions = [] with questionCount = 100', { ...validBackup, questions: [] }],
      [
        '5. 100 questions with 30 damaged',
        {
          ...validBackup,
          questions: validBackup.questions!.map((q, i) => (i < 30 ? { id: q.id, bankId: q.bankId } : q)),
        },
      ],
      [
        '6. duplicate question IDs',
        {
          ...validBackup,
          questions: [validBackup.questions![0], ...validBackup.questions!],
        },
      ],
      [
        '7. questions referencing another bank',
        {
          ...validBackup,
          questions: validBackup.questions!.map((q) => ({ ...q, bankId: 'other-bank' })),
        },
      ],
      [
        '8. bank with only ID, missing metadata/title',
        {
          ...validBackup,
          questionBanks: [{ id: 'bank-A' }],
        },
      ],
      [
        '9. question with non-existent correctOptionIds',
        {
          ...validBackup,
          questions: validBackup.questions!.map((q, i) =>
            i === 0 ? { ...q, correctOptionIds: ['opt-does-not-exist'] } : q,
          ),
        },
      ],
    ]

    for (const [label, payload] of corruptPayloads) {
      const res = await importBackup(JSON.stringify(payload))
      expect(res.ok, label).toBe(false)
      const after = await snapshotAllTables()
      expect(after, label).toEqual(before)
    }
  })

  it('10. valid older backup is flagged by inspectBackup and prunes orphan questionProgress when confirmed', async () => {
    await seedGoodBankA()
    // Seed progress on q99 which will not exist in a smaller 3-question valid backup
    await db.questionProgress.put({
      bankId: 'bank-A',
      questionId: 'q99',
      attempts: 2,
      correctCount: 1,
      incorrectCount: 1,
      status: 'wrong',
      flagged: true,
      lastAnsweredAt: 500,
    })

    const smallerValidBackup = {
      format: 'openquiz-library',
      version: 2,
      exportedAt: 1000,
      sets: [],
      folders: [],
      progress: [],
      modeStats: [],
      questionBanks: [
        {
          id: 'bank-A',
          title: 'Ngân hàng A (bản cũ 3 câu)',
          description: '',
          tags: [],
          createdAt: 100,
          updatedAt: 200,
          schemaVersion: 1,
          revision: 1,
          questionCount: 3,
        },
      ],
      questions: makeBankQuestions(3, 'bank-A'),
      examAttempts: [],
      questionProgress: [],
      examSessions: [],
    }

    const json = JSON.stringify(smallerValidBackup)
    const inspection = await inspectBackup(json)
    expect(inspection.ok).toBe(true)
    if (inspection.ok) {
      expect(inspection.replacingBanks).toHaveLength(1)
      expect(inspection.replacingBanks[0].existingCount).toBe(100)
      expect(inspection.replacingBanks[0].incomingCount).toBe(3)
      expect(inspection.replacingBanks[0].isOlder).toBe(true)
    }

    const restored = await importBackup(json)
    expect(restored.ok).toBe(true)
    expect(await listBankQuestions('bank-A')).toHaveLength(3)
    // Orphan progress for q99 MUST be pruned!
    expect(await db.questionProgress.get(['bank-A', 'q99'] as never)).toBeUndefined()
  })
})

describe('R03: version validation, 10-table mixed-library deep equality & multi-point atomic rollback', () => {
  it('rejects version 99 with newerVersion error and wrong-type versions with invalidVersion', async () => {
    const base = {
      format: 'openquiz-library',
      version: 2,
      exportedAt: Date.now(),
      sets: [
        {
          id: 's1',
          title: 'S1',
          description: '',
          terms: [{ id: 't1', term: 'a', definition: 'b', starred: false }],
          termLang: 'en-US',
          defLang: 'vi-VN',
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      folders: [],
      progress: [],
      modeStats: [],
    }

    const r99 = await importBackup(JSON.stringify({ ...base, version: 99 }))
    expect(r99.ok).toBe(false)
    if (!r99.ok) expect(r99.error).toBe(t.backup.newerVersion)

    for (const badVer of ['2', null, 0, -1, 1.5]) {
      const r = await importBackup(JSON.stringify({ ...base, version: badVer }))
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error).toBe(t.backup.invalidVersion)
    }
  })

  it('round-trips a full 10-table mixed library with deep equality', async () => {
    await db.folders.bulkPut([
      { id: 'f1', name: 'Tiếng Nhật N4', createdAt: 10 },
      { id: 'f2', name: 'Data Engineering', createdAt: 20 },
    ])
    await db.sets.bulkPut([
      {
        id: 's1',
        title: 'Từ vựng Tiếng Nhật',
        description: 'Dòng 1\nDòng 2',
        folderId: 'f1',
        terms: [
          { id: 't1', term: '学校', definition: 'trường học', starred: true },
          { id: 't2', term: '先生', definition: 'giáo viên', starred: false },
        ],
        termLang: 'ja-JP',
        defLang: 'vi-VN',
        createdAt: 100,
        updatedAt: 200,
      },
      {
        id: 's2',
        title: 'SQL',
        description: '',
        folderId: 'f2',
        terms: [{ id: 't3', term: 'JOIN', definition: 'kết nối bảng', starred: false }],
        termLang: 'en-US',
        defLang: 'vi-VN',
        createdAt: 150,
        updatedAt: 250,
      },
    ])
    await db.progress.bulkPut([
      { setId: 's1', termId: 't1', box: 3, status: 'learning', seen: 4, correct: 3, incorrect: 1, lastSeen: 500 },
    ])
    await db.modeStats.bulkPut([
      { id: 's1:match', setId: 's1', mode: 'match', plays: 3, lastPlayed: 600, bestMs: 7500 },
    ])
    await db.settings.put({
      id: 'singleton',
      theme: 'dark',
      promptSide: 'definition',
      typoTolerance: false,
      retypeOnMiss: true,
      ttsEnabled: false,
      shuffleDefault: true,
      starredOnlyDefault: false,
      reducedMotion: false,
      backupReminderDays: 14,
      lastBackupAt: 9999,
      installBannerDismissed: true,
    })

    const bank = await saveQuestionBankWithQuestions(
      { id: 'b-mix', title: 'Đề hỗn hợp KaTeX', subject: 'Xử lý ảnh', folderId: 'f2', tags: ['katex'] },
      makeBankQuestions(4, 'b-mix').map(({ bankId: _b, ...rest }) => rest),
    )
    const qs = await listBankQuestions('b-mix')
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    const sDone = await createExamSession({ bank, mode: 'exam', questions: snapshots, showExplanation: false })
    await submitExamSession(sDone.id, { local: { ...sDone, answers: { q1: ['opt-0', 'opt-1'] } } })
    await createExamSession({ bank, mode: 'practice', questions: snapshots, showExplanation: true })

    const before = await snapshotAllTables()
    const json = JSON.stringify(await exportLibrary())

    await wipeLibrary()
    await db.settings.clear()

    const res = await importBackup(json)
    expect(res.ok).toBe(true)

    const after = await snapshotAllTables()
    expect(after.folders).toEqual(before.folders)
    expect(after.sets).toEqual(before.sets)
    expect(after.progress).toEqual(before.progress)
    expect(after.modeStats).toEqual(before.modeStats)
    expect(after.questionBanks).toEqual(before.questionBanks)
    expect(after.questions).toEqual(before.questions)
    expect(after.examAttempts).toEqual(before.examAttempts)
    expect(after.questionProgress).toEqual(before.questionProgress)
    expect(after.examSessions).toEqual(before.examSessions)
    // Device-local settings fields (lastBackupAt, installBannerDismissed) are intentionally excluded from export
    const { lastBackupAt: _a, installBannerDismissed: _b, ...beforePrefs } = before.settings[0]
    const { lastBackupAt: _c, installBannerDismissed: _d, ...afterPrefs } = after.settings[0]
    expect(afterPrefs).toEqual(beforePrefs)
  })

  it('rolls back atomically on failure at sets, questions, or examAttempts write points', async () => {
    await saveQuestionBankWithQuestions(
      { id: 'keep', title: 'Keep Bank' },
      makeBankQuestions(2, 'keep').map(({ bankId: _b, ...rest }) => rest),
    )
    const before = await snapshotAllTables()
    const json = JSON.stringify(await exportLibrary())

    for (const table of [db.sets, db.questions, db.examAttempts] as const) {
      const spy = vi.spyOn(table, 'bulkPut').mockRejectedValueOnce(new Error('DiskFull'))
      const res = await importBackup(json)
      spy.mockRestore()
      expect(res.ok).toBe(false)
      expect(await snapshotAllTables()).toEqual(before)
    }
  })
})
