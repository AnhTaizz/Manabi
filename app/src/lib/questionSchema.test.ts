import { describe, expect, it } from 'vitest'
import {
  adaptLegacyExamJson,
  hasPositionalOptionReference,
  isLegacyExamFile,
  isQuestionGradable,
} from './questionSchema'

describe('hasPositionalOptionReference', () => {
  it('detects Vietnamese and English positional references', () => {
    expect(
      hasPositionalOptionReference([
        { id: '1', content: 'A' },
        { id: '2', content: 'Cả A và B đều đúng' },
      ]),
    ).toBe(true)
    expect(
      hasPositionalOptionReference([
        { id: '1', content: 'Option 1' },
        { id: '2', content: 'Tất cả các phương án trên' },
      ]),
    ).toBe(true)
    expect(
      hasPositionalOptionReference([
        { id: '1', content: 'Alpha' },
        { id: '2', content: 'All of the above' },
      ]),
    ).toBe(true)
    expect(
      hasPositionalOptionReference([
        { id: '1', content: 'Kitchen' },
        { id: '2', content: 'Pan' },
      ]),
    ).toBe(false)
  })
})

describe('adaptLegacyExamJson', () => {
  it('converts legacy 0-based answer index into stable option IDs', () => {
    const legacy = {
      version: 1 as const,
      id: 'practice-01',
      title: 'Ôn nhanh',
      questions: [
        {
          id: 'q1',
          prompt: 'Công cụ chạy Job?',
          options: ['Spoon', 'Kitchen', 'Pan', 'Carte'],
          answer: 1,
          explanation: 'Kitchen chạy Job.',
        },
      ],
    }
    expect(isLegacyExamFile(legacy)).toBe(true)
    const adapted = adaptLegacyExamJson(legacy)
    expect(adapted.schemaVersion).toBe(1)
    expect(adapted.questions[0].options.map((o) => o.id)).toEqual([
      'opt-0',
      'opt-1',
      'opt-2',
      'opt-3',
    ])
    expect(adapted.questions[0].correctOptionIds).toEqual(['opt-1'])
    expect(adapted.questions[0].originalIndex).toBe(1)
  })

  it('flags out-of-range answer index without guessing', () => {
    const adapted = adaptLegacyExamJson({
      version: 1,
      questions: [{ id: 'q1', prompt: 'Q?', options: ['A', 'B'], answer: 5 }],
    })
    expect(adapted.questions[0].correctOptionIds).toEqual([])
    expect(adapted.questions[0]._invalidAnswerIndex).toBe(5)
    expect(isQuestionGradable(adapted.questions[0])).toBe(false)
  })
})
