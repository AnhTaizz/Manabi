import { describe, expect, it } from 'vitest'
import examJsonRaw from '../../../samples/exam.json?raw'
import sampleJsonRaw from '../../../samples/question-bank-v1.json?raw'
import sampleCsvRaw from '../../../samples/question-bank-v1.csv?raw'
import sampleTsvRaw from '../../../samples/question-bank-v1.tsv?raw'
import { parseQuestionBankInput } from './questionImport'

describe('parseQuestionBankInput', () => {
  it('imports legacy samples/exam.json with exact 4 questions and B C A D answers', () => {
    const report = parseQuestionBankInput(examJsonRaw)
    expect(report.detectedFormat).toBe('legacy-json')
    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual([])
    expect(report.questions).toHaveLength(4)
    expect(report.questions.map((q) => q.correctOptionIds[0])).toEqual([
      'opt-1',
      'opt-2',
      'opt-0',
      'opt-3',
    ])
    expect(
      report.questions.map((q) => q.options.find((o) => o.id === q.correctOptionIds[0])?.content),
    ).toEqual(['Kitchen', 'HAVING', 'git status', 'dict'])
  })

  it('imports samples/question-bank-v1.json, csv and tsv cleanly', () => {
    const jsonRep = parseQuestionBankInput(sampleJsonRaw)
    expect(jsonRep.detectedFormat).toBe('json')
    expect(jsonRep.errors).toEqual([])
    expect(jsonRep.questions).toHaveLength(6)
    expect(jsonRep.questions[5].lockOptionOrder).toBe(true)

    const csvRep = parseQuestionBankInput(sampleCsvRaw)
    expect(csvRep.detectedFormat).toBe('csv')
    expect(csvRep.errors).toEqual([])
    expect(csvRep.questions).toHaveLength(4)
    expect(csvRep.questions[1].type).toBe('multiple_choice')
    expect(csvRep.questions[1].correctOptionIds).toEqual(['opt-0', 'opt-1', 'opt-2'])
    expect(csvRep.questions[1].prompt).toContain('\n')

    const tsvRep = parseQuestionBankInput(sampleTsvRaw)
    expect(tsvRep.detectedFormat).toBe('tsv')
    expect(tsvRep.errors).toEqual([])
    expect(tsvRep.questions).toHaveLength(3)
  })

  it('rejects invalid JSON, duplicate IDs, out-of-range answers, empty options, and multiple answers in single_choice', () => {
    expect(parseQuestionBankInput('{bad json').errors.length).toBeGreaterThan(0)

    const bad = parseQuestionBankInput(
      JSON.stringify({
        schemaVersion: 1,
        title: 'Bad',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: '',
            options: [{ id: 'o1', content: 'A' }],
            correctOptionIds: ['o1'],
          },
          {
            id: 'q1',
            type: 'single_choice',
            prompt: 'Valid?',
            options: [
              { id: 'o1', content: 'A' },
              { id: 'o1', content: '' },
            ],
            correctOptionIds: ['o1', 'o99'],
          },
          {
            id: 'q3',
            type: 'single_choice',
            prompt: 'Two answers?',
            options: [
              { id: 'o1', content: 'A' },
              { id: 'o2', content: 'B' },
            ],
            correctOptionIds: ['o1', 'o2'],
          },
        ],
      }),
    )
    expect(bad.errors.length).toBeGreaterThanOrEqual(6)
  })

  it('keeps questions without answers as ungradable warnings instead of dropping them', () => {
    const rep = parseQuestionBankInput(
      JSON.stringify({
        schemaVersion: 1,
        title: 'Missing answer',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: 'Chưa có đáp án?',
            options: [
              { id: 'o1', content: 'Một' },
              { id: 'o2', content: 'Hai' },
            ],
            correctOptionIds: [],
          },
        ],
      }),
    )
    expect(rep.errors).toEqual([])
    expect(rep.warnings).toHaveLength(1)
    expect(rep.questions).toHaveLength(1)
    expect(rep.stats.ungradable).toBe(1)
    expect(rep.stats.valid).toBe(0)
  })
})
