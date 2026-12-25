import { beforeEach, expect, it } from 'vitest'
import { db } from '../lib/db'
import { dayOf } from '../lib/schedule'
import { exportLibrary, importBackup, wipeLibrary } from '../lib/backup'
import { matchQuestions, selectExamQuestions } from '../lib/examEngine'
import { listBankProgress, listBankQuestions, saveQuestionBankWithQuestions } from './questionBanks'
import { createExamSession, submitExamSession } from './examSessions'

beforeEach(async () => {
  await wipeLibrary()
  await saveQuestionBankWithQuestions({ id: 'b', title: 'Đề' }, [
    {
      id: 'q1',
      originalIndex: 1,
      type: 'single_choice',
      prompt: 'Hỏi?',
      options: [
        { id: 'a', content: 'x' },
        { id: 'b', content: 'y' },
      ],
      correctOptionIds: ['a'],
    },
  ])
})

const answer = async (picked: string[]) => {
  const bank = (await db.questionBanks.get('b'))!
  const { snapshots } = selectExamQuestions(await listBankQuestions('b'), new Map(), {
    scope: 'all',
    shuffleQuestions: false,
    shuffleOptions: false,
  })
  const session = await createExamSession({ bank, mode: 'practice', questions: snapshots, showExplanation: true })
  const local = { ...session, answers: { q1: picked } }
  await submitExamSession(session.id, { local })
  // Handing in twice must not count as two right answers in a row.
  await submitExamSession(session.id, { local })
}
const waiting = async () =>
  matchQuestions(await listBankQuestions('b'), await listBankProgress('b'), { scope: 'all', status: 'review' }).gradable.length

it('nộp bài thật: sai, đúng thì còn trong danh sách; đúng thêm lần nữa mới rời đi', async () => {
  await answer(['b'])
  expect(await waiting()).toBe(1)
  await answer(['a'])
  expect(await waiting()).toBe(1)
  await answer([])
  expect(await waiting()).toBe(1)
  await answer(['a'])
  expect(await waiting()).toBe(0)
  await answer(['b'])
  expect(await waiting()).toBe(1)
})

it('chuỗi đúng đi theo bản sao lưu; bản cũ không có chuỗi và giá trị hỏng vẫn khôi phục được', async () => {
  await answer(['b'])
  await answer(['a'])
  const backup = await exportLibrary()
  await wipeLibrary()
  expect((await importBackup(JSON.stringify(backup))).ok).toBe(true)
  expect((await listBankProgress('b')).get('q1')?.correctStreak).toBe(1)
  expect(await waiting()).toBe(1)

  for (const correctStreak of [undefined, 'hai', -1, null]) {
    await wipeLibrary()
    const old = { ...backup, questionProgress: backup.questionProgress!.map((p) => ({ ...p, correctStreak })) }
    expect((await importBackup(JSON.stringify(old))).ok).toBe(true)
    const row = (await listBankProgress('b')).get('q1')!
    expect('correctStreak' in row).toBe(false)
    expect(row).toMatchObject({ attempts: 2, correctCount: 1, incorrectCount: 1, status: 'correct' })
    expect(await waiting()).toBe(0)
  }
})

it('nộp bài ghi lịch ôn, bộ lọc "đến hạn" và bản sao lưu dùng đúng lịch đó', async () => {
  const due = async () =>
    matchQuestions(await listBankQuestions('b'), await listBankProgress('b'), { scope: 'all', status: 'due' }).gradable.length
  await answer(['a'])
  const row = (await listBankProgress('b')).get('q1')!
  const today = dayOf(Date.now())
  // Handed in twice, scheduled once.
  expect(row.review).toMatchObject({ step: 0, last: today, due: today + 1 })
  expect(await due()).toBe(0)

  await db.questionProgress.put({ ...row, review: { step: 0, last: today - 1, due: today } })
  expect(await due()).toBe(1)
  await answer(['a'])
  expect((await listBankProgress('b')).get('q1')?.review).toMatchObject({ step: 1, due: today + 3 })
  expect(await due()).toBe(0)

  const backup = await exportLibrary()
  const saved = (await listBankProgress('b')).get('q1')
  await wipeLibrary()
  expect((await importBackup(JSON.stringify(backup))).ok).toBe(true)
  expect((await listBankProgress('b')).get('q1')).toEqual(saved)

  await wipeLibrary()
  const broken = { ...backup, questionProgress: backup.questionProgress!.map((p) => ({ ...p, review: { step: 'x' } })) }
  expect((await importBackup(JSON.stringify(broken))).ok).toBe(true)
  const kept = (await listBankProgress('b')).get('q1')!
  expect('review' in kept).toBe(false)
  expect(kept.correctCount).toBe(2)
})
