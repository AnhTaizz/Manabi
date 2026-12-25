import { describe, expect, it } from 'vitest'
import { chapterStats, reviewQuestionIds, subjectStats, summarizeQuestions } from './bankStats'
import { matchQuestions } from './examEngine'
import { isQuestionDue, needsReview, nextQuestionReview, nextStreak, questionReview } from './review'
import { dayOf } from './schedule'
import type { Question, QuestionBank, QuestionGrade, QuestionProgress } from './questionSchema'

const progress = (questionId: string, over: Partial<QuestionProgress> = {}): QuestionProgress => ({
  bankId: 'b',
  questionId,
  attempts: 0,
  correctCount: 0,
  incorrectCount: 0,
  status: 'unseen',
  flagged: false,
  lastAnsweredAt: 0,
  ...over,
})

/** What a run of answers leaves behind, following the same steps as a submit. */
const after = (grades: QuestionGrade[], start = progress('q')) =>
  grades.reduce<QuestionProgress>((p, grade) => {
    const correctStreak = nextStreak(p, grade)
    if (grade === 'unanswered') return p
    return {
      ...p,
      correctStreak,
      status: grade,
      attempts: p.attempts + 1,
      correctCount: p.correctCount + (grade === 'correct' ? 1 : 0),
      incorrectCount: p.incorrectCount + (grade === 'wrong' ? 1 : 0),
    }
  }, start)

describe('danh sách cần ôn', () => {
  const C = 'correct'
  const W = 'wrong'
  const N = 'unanswered'
  it.each<[string, QuestionGrade[], boolean]>([
    ['chưa làm', [], false],
    ['đúng ngay từ đầu', [C], false],
    ['sai', [W], true],
    ['sai, đúng', [W, C], true],
    ['sai, đúng, đúng', [W, C, C], false],
    ['sai, đúng, sai', [W, C, W], true],
    ['sai, đúng, sai, đúng', [W, C, W, C], true],
    ['bỏ trống không tính là đúng', [W, C, N], true],
    ['bỏ trống không cắt chuỗi đúng', [W, C, N, C], false],
    ['đúng nhiều lần rồi mới sai', [C, C, C, W], true],
  ])('%s', (_name, grades, expected) => {
    expect(needsReview(after(grades))).toBe(expected)
  })

  it('không kéo lại câu cũ đã đúng ở lần gần nhất, và giữ câu cũ đang sai', () => {
    const oldRight = progress('q', { attempts: 3, correctCount: 1, incorrectCount: 2, status: 'correct' })
    const oldWrong = progress('q', { attempts: 1, incorrectCount: 1, status: 'wrong' })
    expect(needsReview(oldRight)).toBe(false)
    expect(needsReview(after(['correct'], oldRight))).toBe(false)
    expect(needsReview(after(['unanswered'], oldRight))).toBe(false)
    expect(needsReview(oldWrong)).toBe(true)
    expect(needsReview(after(['correct'], oldWrong))).toBe(true)
    expect(needsReview(after(['correct', 'correct'], oldWrong))).toBe(false)
  })
})

const question = (n: number, chapter?: string, over: Partial<Question> = {}): Question => ({
  id: `q${n}`,
  bankId: 'b',
  originalIndex: n,
  type: 'single_choice',
  prompt: `Câu ${n}`,
  options: [
    { id: 'a', content: 'x' },
    { id: 'b', content: 'y' },
  ],
  correctOptionIds: ['a'],
  ...(chapter ? { chapter } : {}),
  ...over,
})

// Chương 1: q1 q2 (q3 has no key). Chương 2: q4 q5. No chapter: q6. Chương 3: q7, never done.
const questions = [
  question(1, 'Chương 1'),
  question(2, 'Chương 1'),
  question(3, 'Chương 1', { correctOptionIds: [] }),
  question(4, 'Chương 2'),
  question(5, 'Chương 2'),
  question(6),
  question(7, 'Chương 3'),
]
const rows = [
  // 7 of 8 right, one more right answer to go.
  progress('q1', { attempts: 8, correctCount: 7, incorrectCount: 1, status: 'correct', correctStreak: 1 }),
  // Answered while it still had a key: must not count anywhere.
  progress('q3', { attempts: 9, incorrectCount: 9, status: 'wrong', correctStreak: 0, flagged: true }),
  // 1 of 3 and 1 of 3 right: 2 of 6.
  progress('q4', { attempts: 3, correctCount: 1, incorrectCount: 2, status: 'wrong', correctStreak: 0 }),
  progress('q5', { attempts: 3, correctCount: 1, incorrectCount: 2, status: 'correct', correctStreak: 2, flagged: true }),
  // Only 4 answers, all wrong.
  progress('q6', { attempts: 4, incorrectCount: 4, status: 'wrong', correctStreak: 0 }),
  // A question deleted from the bank since.
  progress('gone', { attempts: 5, incorrectCount: 5, status: 'wrong' }),
]
const map = new Map(rows.map((p) => [p.questionId, p]))

describe('thống kê', () => {
  it('tính theo chương, yếu nhất trước, chưa đủ dữ liệu ở cuối', () => {
    expect(chapterStats(questions, map)).toEqual([
      { chapter: 'Chương 2', total: 2, done: 2, review: 1, answers: 6, correctAnswers: 2, accuracy: 33.3, questionIds: ['q4', 'q5'], reviewIds: ['q4'] },
      { chapter: 'Chương 1', total: 2, done: 1, review: 1, answers: 8, correctAnswers: 7, accuracy: 87.5, questionIds: ['q1', 'q2'], reviewIds: ['q1'] },
      { chapter: '', total: 1, done: 1, review: 1, answers: 4, correctAnswers: 0, accuracy: null, questionIds: ['q6'], reviewIds: ['q6'] },
      { chapter: 'Chương 3', total: 1, done: 0, review: 0, answers: 0, correctAnswers: 0, accuracy: null, questionIds: ['q7'], reviewIds: [] },
    ])
    expect(summarizeQuestions(questions, map)).toEqual({ total: 6, done: 4, review: 3, answers: 18, correctAnswers: 9, accuracy: 50 })
    expect(reviewQuestionIds(questions, map)).toEqual(['q1', 'q4', 'q6'])
  })

  it('gộp ngân hàng cùng môn dù viết hoa khác nhau, không trộn tiến độ giữa các ngân hàng', () => {
    const bank = (id: string, subject?: string): QuestionBank => ({
      id, title: `Đề ${id}`, description: '', tags: [], createdAt: 1, updatedAt: 1, schemaVersion: 1, revision: 1, questionCount: 1,
      ...(subject ? { subject } : {}),
    })
    // Every bank has a question called q1.
    const all = ['x', 'y', 'z'].map((bankId) => question(1, undefined, { bankId }))
    const result = subjectStats(
      [bank('x', 'Cơ sở dữ liệu'), bank('y', 'cơ sở dữ LIỆU '), bank('z')],
      all,
      [
        progress('q1', { bankId: 'x', attempts: 6, correctCount: 6, status: 'correct', correctStreak: 6 }),
        progress('q1', { bankId: 'y', attempts: 4, correctCount: 1, incorrectCount: 3, status: 'wrong', correctStreak: 0 }),
      ],
    )
    expect(result.map((s) => [s.subject, s.total, s.done, s.review, s.accuracy, s.banks.map((b) => b.id)])).toEqual([
      ['Cơ sở dữ liệu', 2, 2, 1, 70, ['x', 'y']],
      ['', 1, 0, 0, null, ['z']],
    ])
  })
})

describe('lọc kết hợp', () => {
  const ids = (filter: Parameters<typeof matchQuestions>[2]) => {
    const { gradable, ungradableCount } = matchQuestions(questions, map, filter)
    return [gradable.map((q) => q.id), ungradableCount]
  }
  it('ghép chương hoặc khoảng câu với trạng thái', () => {
    expect(ids({ scope: 'chapter', chapter: 'Chương 1', status: 'review' })).toEqual([['q1'], 1])
    expect(ids({ scope: 'chapter', chapter: 'Chương 1', status: 'unseen' })).toEqual([['q2'], 0])
    expect(ids({ scope: 'chapter', chapter: '', status: 'review' })).toEqual([['q6'], 0])
    expect(ids({ scope: 'range', rangeStart: 4, rangeEnd: 7, status: 'review' })).toEqual([['q4', 'q6'], 0])
    expect(ids({ scope: 'range', rangeStart: 4, rangeEnd: 7, status: 'flagged' })).toEqual([['q5'], 0])
    expect(ids({ scope: 'all', status: 'unseen' })).toEqual([['q2', 'q7'], 0])
    expect(ids({ scope: 'all' })).toEqual([['q1', 'q2', 'q4', 'q5', 'q6', 'q7'], 1])
  })
})

describe('lịch ôn của câu hỏi', () => {
  const noon = (date: string) => new Date(`${date}T12:00:00`).getTime()
  const day = (date: string) => dayOf(noon(date))

  it('đúng khi đến hạn thì thưa dần, sai thì hôm sau, bỏ trống không đổi', () => {
    let row = progress('q', { attempts: 1, lastAnsweredAt: noon('2026-01-01') })
    const submit = (date: string, grade: QuestionGrade) => {
      row = { ...row, review: nextQuestionReview(row, grade, noon(date)) }
      return row.review?.due
    }
    row = { ...row, review: nextQuestionReview(undefined, 'correct', noon('2026-01-01')) }
    expect(row.review?.due).toBe(day('2026-01-02'))
    expect(submit('2026-01-01', 'correct')).toBe(day('2026-01-02'))
    expect(submit('2026-01-02', 'unanswered')).toBe(day('2026-01-02'))
    expect(submit('2026-01-02', 'correct')).toBe(day('2026-01-05'))
    expect(submit('2026-01-05', 'wrong')).toBe(day('2026-01-06'))
  })

  it('câu chưa làm không có hạn ôn, kể cả khi đã đánh dấu hoặc bỏ trống', () => {
    expect(nextQuestionReview(undefined, 'unanswered', noon('2026-01-01'))).toBeUndefined()
    expect(isQuestionDue(undefined)).toBe(false)
    expect(isQuestionDue(progress('q', { flagged: true }))).toBe(false)
  })

  it('câu làm trước khi có lịch được tính từ lần trả lời gần nhất', () => {
    const old = { attempts: 3, lastAnsweredAt: noon('2026-01-01') }
    const due = (over: Partial<QuestionProgress>) => questionReview(progress('q', { ...old, ...over }))?.due
    expect(due({ status: 'wrong', correctStreak: 0 })).toBe(day('2026-01-02'))
    expect(due({ status: 'correct' })).toBe(day('2026-01-02'))
    expect(due({ status: 'correct', correctStreak: 3 })).toBe(day('2026-01-08'))
    const row = progress('q', { ...old, status: 'correct', correctStreak: 3 })
    expect(isQuestionDue(row, noon('2026-01-07'))).toBe(false)
    expect(isQuestionDue(row, noon('2026-01-08'))).toBe(true)
  })
})
