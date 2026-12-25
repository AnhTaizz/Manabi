import { beforeEach, expect, it } from 'vitest'
import { db } from '../lib/db'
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
