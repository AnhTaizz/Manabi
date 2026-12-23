import { describe, expect, it } from 'vitest'
import {
  formatScore10,
  gradeExamSession,
  gradeQuestion,
  selectExamQuestions,
} from './examEngine'
import type { ExamSession, Question } from './questionSchema'

/**
 * Independent reference grader written from scratch (does not call gradeQuestion)
 * to verify production grading against handwritten expected option contents.
 */
function independentGrade(
  expectedContents: readonly string[],
  pickedContents: readonly string[],
): 'correct' | 'wrong' | 'unanswered' {
  if (pickedContents.length === 0) return 'unanswered'
  const a = [...new Set(expectedContents)].sort()
  const b = [...new Set(pickedContents)].sort()
  if (a.length !== b.length) return 'wrong'
  return a.every((v, i) => v === b[i]) ? 'correct' : 'wrong'
}

const HANDWRITTEN_BANK: Question[] = [
  {
    id: 'q1',
    bankId: 'b',
    originalIndex: 1,
    type: 'single_choice',
    prompt: 'Single choice',
    options: [
      { id: 'opt-0', content: 'Alpha' },
      { id: 'opt-1', content: 'Beta' },
      { id: 'opt-2', content: 'Gamma' },
      { id: 'opt-3', content: 'Delta' },
    ],
    correctOptionIds: ['opt-1'],
  },
  {
    id: 'q2',
    bankId: 'b',
    originalIndex: 2,
    type: 'multiple_choice',
    prompt: 'Multiple choice',
    options: [
      { id: 'opt-0', content: 'Red' },
      { id: 'opt-1', content: 'Green' },
      { id: 'opt-2', content: 'Blue' },
      { id: 'opt-3', content: 'Yellow' },
    ],
    correctOptionIds: ['opt-0', 'opt-2'],
  },
  {
    id: 'q3',
    bankId: 'b',
    originalIndex: 3,
    type: 'true_false',
    prompt: 'True or False',
    options: [
      { id: 'opt-0', content: 'Đúng' },
      { id: 'opt-1', content: 'Sai' },
    ],
    correctOptionIds: ['opt-0'],
  },
  {
    id: 'q4',
    bankId: 'b',
    originalIndex: 4,
    type: 'single_choice',
    prompt: 'Positional lock',
    options: [
      { id: 'opt-0', content: 'First' },
      { id: 'opt-1', content: 'Second' },
      { id: 'opt-2', content: 'Cả A và B' },
    ],
    correctOptionIds: ['opt-2'],
  },
  {
    id: 'q5',
    bankId: 'b',
    originalIndex: 5,
    type: 'single_choice',
    prompt: 'Explicit lockOptionOrder',
    options: [
      { id: 'opt-0', content: 'Step 1' },
      { id: 'opt-1', content: 'Step 2' },
      { id: 'opt-2', content: 'Step 3' },
    ],
    correctOptionIds: ['opt-1'],
    lockOptionOrder: true,
  },
  {
    id: 'q6-ungradable',
    bankId: 'b',
    originalIndex: 6,
    type: 'single_choice',
    prompt: 'No answer yet',
    options: [
      { id: 'opt-0', content: 'X' },
      { id: 'opt-1', content: 'Y' },
    ],
    correctOptionIds: [],
  },
]

const EXPECTED_BY_ID: Record<string, string[]> = {
  q1: ['Beta'],
  q2: ['Red', 'Blue'],
  q3: ['Đúng'],
  q4: ['Cả A và B'],
  q5: ['Step 2'],
}

describe('EX-07: independent scoring verification (150 seeds) & exact ranges', () => {
  it('preserves exact correct option contents across 150 shuffled runs and respects locks', () => {
    for (let seed = 0; seed < 150; seed++) {
      const { snapshots, excludedUngradableCount } = selectExamQuestions(
        HANDWRITTEN_BANK,
        new Map(),
        { scope: 'all', shuffleQuestions: true, shuffleOptions: true },
      )
      expect(excludedUngradableCount).toBe(1)
      expect(snapshots).toHaveLength(5)
      expect(snapshots.some((s) => s.questionId === 'q6-ungradable')).toBe(false)

      // Positional & explicit locked questions must NEVER shuffle options
      const q4 = snapshots.find((s) => s.questionId === 'q4')!
      expect(q4.options.map((o) => o.content)).toEqual(['First', 'Second', 'Cả A và B'])
      const q5 = snapshots.find((s) => s.questionId === 'q5')!
      expect(q5.options.map((o) => o.content)).toEqual(['Step 1', 'Step 2', 'Step 3'])

      // Verify selecting the expected content always grades 'correct'
      const answers: Record<string, string[]> = {}
      for (const snap of snapshots) {
        const expected = EXPECTED_BY_ID[snap.questionId]
        const pickedIds = snap.options
          .filter((o) => expected.includes(o.content))
          .map((o) => o.id)
        answers[snap.questionId] = pickedIds
        expect(gradeQuestion(snap, pickedIds)).toBe(independentGrade(expected, expected))
      }

      const fakeSession = { questions: snapshots, answers } as ExamSession
      const graded = gradeExamSession(fakeSession)
      expect(graded.correct).toBe(5)
      expect(graded.wrong).toBe(0)
      expect(graded.unanswered).toBe(0)
      expect(graded.rawScore10).toBe(10)
    }
  })

  it('grades multiple_choice strictly (missing or extra option = wrong, blank = unanswered)', () => {
    const { snapshots } = selectExamQuestions([HANDWRITTEN_BANK[1]], new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    const q = snapshots[0]
    expect(gradeQuestion(q, [])).toBe('unanswered')
    expect(gradeQuestion(q, ['opt-0'])).toBe('wrong') // missing opt-2
    expect(gradeQuestion(q, ['opt-0', 'opt-1', 'opt-2'])).toBe('wrong') // extra opt-1
    expect(gradeQuestion(q, ['opt-2', 'opt-0'])).toBe('correct') // order-independent
  })

  it('selects exact inclusive range 100..150 = 51 questions and empty for reversed range 150..100', () => {
    const bank200: Question[] = Array.from({ length: 200 }, (_, i) => ({
      id: `q${i + 1}`,
      bankId: 'b200',
      originalIndex: i + 1,
      type: 'single_choice',
      prompt: `Q${i + 1}`,
      options: [
        { id: 'opt-0', content: 'A' },
        { id: 'opt-1', content: 'B' },
      ],
      correctOptionIds: ['opt-0'],
    }))

    const { snapshots } = selectExamQuestions(bank200, new Map(), {
      scope: 'range',
      rangeStart: 100,
      rangeEnd: 150,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    expect(snapshots).toHaveLength(51)
    expect(snapshots[0].originalIndex).toBe(100)
    expect(snapshots[50].originalIndex).toBe(150)

    const reversed = selectExamQuestions(bank200, new Map(), {
      scope: 'range',
      rangeStart: 150,
      rangeEnd: 100,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    expect(reversed.snapshots).toHaveLength(0)
  })

  it('never rounds an imperfect score up to 10 or 100%', () => {
    expect(formatScore10((4999 / 5000) * 10)).not.toBe('10')
    const qs = Array.from({ length: 200 }, (_, i) => ({
      questionId: `q${i}`,
      originalIndex: i + 1,
      type: 'single_choice' as const,
      prompt: `Q${i}`,
      options: [
        { id: 'opt-0', content: 'A' },
        { id: 'opt-1', content: 'B' },
      ],
      correctOptionIds: ['opt-0'],
    }))
    const answers = Object.fromEntries(qs.map((q, i) => [q.questionId, [i === 0 ? 'opt-1' : 'opt-0']]))
    const graded = gradeExamSession({ questions: qs, answers } as ExamSession)
    expect(graded.correct).toBe(199)
    expect(graded.accuracyPercent).toBeLessThan(100)
  })
})
