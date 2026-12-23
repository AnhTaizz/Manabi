import { describe, expect, it } from 'vitest'
import {
  formatScore10,
  getWrongQuestionIds,
  gradeExamSession,
  gradeQuestion,
  selectExamQuestions,
} from './examEngine'
import { parseQuestionBankInput } from './questionImport'
import type { Question } from './questionSchema'

const EXAM_JSON = JSON.stringify({
  version: 1,
  id: 'practice-01',
  title: 'Ôn nhanh kiến thức CNTT',
  questions: [
    { id: 'q1', prompt: 'Trong Pentaho Data Integration, công cụ dòng lệnh nào chạy Job?', options: ['Spoon', 'Kitchen', 'Pan', 'Carte'], answer: 1, explanation: 'Kitchen chạy Job. Pan chạy Transformation.' },
    { id: 'q2', prompt: 'Trong SQL, mệnh đề nào lọc nhóm sau khi đã tổng hợp?', options: ['WHERE', 'ORDER BY', 'HAVING', 'FROM'], answer: 2, explanation: 'HAVING lọc nhóm sau khi tổng hợp.' },
    { id: 'q3', prompt: 'Lệnh Git nào cho biết các tệp đã thay đổi?', options: ['git status', 'git init', 'git clone', 'git branch'], answer: 0, explanation: 'git status liệt kê thay đổi.' },
    { id: 'q4', prompt: 'Kiểu dữ liệu Python nào lưu các cặp khóa và giá trị?', options: ['list', 'tuple', 'set', 'dict'], answer: 3, explanation: 'dict ánh xạ khóa tới giá trị.' },
  ],
})

const examQuestions = (): Question[] => {
  const rep = parseQuestionBankInput(EXAM_JSON)
  return rep.questions.map((q) => ({ ...q, bankId: 'practice-01' }))
}

describe('examEngine with samples/exam.json', () => {
  it('scores 4/4 (10), all-A original order 1/4 (2.5), and all-blank 0/4 (0)', () => {
    const qs = examQuestions()
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })

    // All correct: B, C, A, D -> opt-1, opt-2, opt-0, opt-3
    const perfect = gradeExamSession({
      questions: snapshots,
      answers: { q1: ['opt-1'], q2: ['opt-2'], q3: ['opt-0'], q4: ['opt-3'] },
    })
    expect(perfect.correct).toBe(4)
    expect(perfect.rawScore10).toBe(10)
    expect(formatScore10(perfect.rawScore10)).toBe('10')

    // All A in original order -> only q3 (opt-0) is correct -> 1/4 = 2.5
    const allA = gradeExamSession({
      questions: snapshots,
      answers: { q1: ['opt-0'], q2: ['opt-0'], q3: ['opt-0'], q4: ['opt-0'] },
    })
    expect(allA.correct).toBe(1)
    expect(allA.wrong).toBe(3)
    expect(allA.unanswered).toBe(0)
    expect(allA.rawScore10).toBe(2.5)
    expect(getWrongQuestionIds({ questions: snapshots, answers: { q1: ['opt-0'], q2: ['opt-0'], q3: ['opt-0'], q4: ['opt-0'] } })).toEqual([
      'q1',
      'q2',
      'q4',
    ])

    // All blank -> 0/4 unanswered (distinct from wrong)
    const blank = gradeExamSession({ questions: snapshots, answers: {} })
    expect(blank.correct).toBe(0)
    expect(blank.wrong).toBe(0)
    expect(blank.unanswered).toBe(4)
    expect(blank.rawScore10).toBe(0)
  })

  it('preserves correct answer when options are shuffled and locks positional references', () => {
    const qs = examQuestions()
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: true,
      shuffleOptions: true,
    })
    const answers = Object.fromEntries(snapshots.map((s) => [s.questionId, s.correctOptionIds]))
    expect(gradeExamSession({ questions: snapshots, answers }).correct).toBe(4)

    const positionalQ: Question = {
      id: 'p1',
      bankId: 'b1',
      originalIndex: 1,
      type: 'single_choice',
      prompt: 'Chọn đáp án đúng',
      options: [
        { id: 'opt-0', content: 'Một' },
        { id: 'opt-1', content: 'Hai' },
        { id: 'opt-2', content: 'Cả A và B đều đúng' },
      ],
      correctOptionIds: ['opt-2'],
    }
    const res = selectExamQuestions([positionalQ], new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: true,
    })
    expect(res.snapshots[0].orderLocked).toBe(true)
    expect(res.snapshots[0].options.map((o) => o.id)).toEqual(['opt-0', 'opt-1', 'opt-2'])
  })

  it('selects exact inclusive range 100..150 (51 questions) and enforces strict multiple_choice grading', () => {
    const many: Question[] = Array.from({ length: 200 }, (_, i) => ({
      id: `q${i + 1}`,
      bankId: 'b1',
      originalIndex: i + 1,
      type: 'single_choice',
      prompt: `Câu ${i + 1}`,
      options: [
        { id: 'opt-0', content: 'A' },
        { id: 'opt-1', content: 'B' },
      ],
      correctOptionIds: ['opt-0'],
    }))
    const { snapshots } = selectExamQuestions(many, new Map(), {
      scope: 'range',
      rangeStart: 100,
      rangeEnd: 150,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    expect(snapshots).toHaveLength(51)
    expect(snapshots[0].originalIndex).toBe(100)
    expect(snapshots[50].originalIndex).toBe(150)

    const mc = { type: 'multiple_choice' as const, correctOptionIds: ['opt-0', 'opt-2'] }
    expect(gradeQuestion(mc, ['opt-0', 'opt-2'])).toBe('correct')
    expect(gradeQuestion(mc, ['opt-0'])).toBe('wrong') // missing one
    expect(gradeQuestion(mc, ['opt-0', 'opt-1', 'opt-2'])).toBe('wrong') // extra one
    expect(gradeQuestion(mc, [])).toBe('unanswered')
  })
})
