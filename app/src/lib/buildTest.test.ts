import { describe, expect, it } from 'vitest'
import { grade } from './grade'
import {
  DEFAULT_TEST_CONFIG,
  MATCHING_GROUP_SIZE,
  askedOptions,
  buildTest,
  totalWeight,
  type TestConfig,
} from './buildTest'
import type { Term } from './types'

const terms: Term[] = Array.from({ length: 12 }, (_, i) => ({
  id: `t${i}`,
  term: `term-${i}`,
  definition: `def-${i}`,
  starred: i < 3,
}))

const config = (patch: Partial<TestConfig> = {}): TestConfig => ({
  ...DEFAULT_TEST_CONFIG,
  ...patch,
})

describe('buildTest', () => {
  it('produces the requested number of questions', () => {
    expect(buildTest(terms, config({ questionCount: 6 }))).toHaveLength(6)
  })

  it('never repeats a term within one test', () => {
    const questions = buildTest(terms, config({ questionCount: 12 }))
    const used = questions.flatMap((q) => (q.type === 'matching' ? q.pairs : [q.term]))
    expect(new Set(used.map((t) => t.id)).size).toBe(used.length)
  })

  it('only emits the enabled question types', () => {
    const questions = buildTest(
      terms,
      config({ types: { written: true, choice: false, trueFalse: false, matching: false } }),
    )
    expect(questions.every((q) => q.type === 'written')).toBe(true)
  })

  it('spreads questions across the enabled types', () => {
    const questions = buildTest(
      terms,
      config({
        questionCount: 8,
        types: { written: true, choice: true, trueFalse: false, matching: false },
      }),
    )
    const kinds = new Set(questions.map((q) => q.type))
    expect(kinds).toEqual(new Set(['written', 'choice']))
  })

  it('gives multiple choice four options including the right one', () => {
    const questions = buildTest(
      terms,
      config({ types: { written: false, choice: true, trueFalse: false, matching: false } }),
    )
    for (const question of questions) {
      if (question.type !== 'choice') continue
      expect(question.choices).toHaveLength(4)
      expect(question.choices.map((c) => c.id)).toContain(question.term.id)
    }
  })

  it('falls back to written when a type has too few terms to be meaningful', () => {
    const two = terms.slice(0, 2)
    const questions = buildTest(
      two,
      config({ types: { written: false, choice: true, trueFalse: false, matching: false } }),
    )
    expect(questions.every((q) => q.type === 'written')).toBe(true)
  })

  it('labels true/false questions consistently with what they show', () => {
    const questions = buildTest(
      terms,
      config({
        questionCount: 12,
        types: { written: false, choice: false, trueFalse: true, matching: false },
      }),
    )
    for (const question of questions) {
      if (question.type !== 'trueFalse') continue
      expect(question.isTrue).toBe(question.shown === question.expected)
    }
  })

  it('groups matching questions and counts each pair separately', () => {
    const questions = buildTest(
      terms,
      config({
        questionCount: 10,
        types: { written: false, choice: false, trueFalse: false, matching: true },
      }),
    )
    expect(questions).toHaveLength(2)
    for (const question of questions) {
      expect(question.type).toBe('matching')
      if (question.type === 'matching') {
        expect(question.pairs).toHaveLength(MATCHING_GROUP_SIZE)
        expect(question.answers).toHaveLength(MATCHING_GROUP_SIZE)
      }
    }
    expect(totalWeight(questions)).toBe(10)
  })

  it('restricts to starred terms when asked', () => {
    const questions = buildTest(terms, config({ questionCount: 10, starredOnly: true }))
    const used = questions.flatMap((q) => (q.type === 'matching' ? q.pairs : [q.term]))
    expect(used.every((t) => t.starred)).toBe(true)
  })

  it('ignores the starred filter when nothing is starred', () => {
    const none = terms.map((t) => ({ ...t, starred: false }))
    expect(buildTest(none, config({ starredOnly: true })).length).toBeGreaterThan(0)
  })

  it('swaps the prompt side on request', () => {
    const [question] = buildTest(
      terms,
      config({
        questionCount: 1,
        promptSide: 'definition',
        types: { written: true, choice: false, trueFalse: false, matching: false },
      }),
    )
    if (question.type === 'matching') throw new Error('unexpected matching question')
    expect(question.prompt).toBe(question.term.definition)
    expect(question.expected).toBe(question.term.term)
  })

  it('takes wrong choices from the rest of the set when asking only a few cards', () => {
    const few = terms.slice(0, 2)
    const types = { written: false, choice: true, trueFalse: false, matching: false }
    const questions = buildTest(few, config({ questionCount: 2, types }), Math.random, terms)
    expect(questions).toHaveLength(2)
    for (const question of questions) {
      if (question.type !== 'choice') throw new Error('expected a choice question')
      expect(few).toContainEqual(question.term)
      expect(question.choices).toHaveLength(4)
      expect(new Set(question.choices.map((o) => o.id)).size).toBe(4)
    }
  })

  it('never offers a second right answer or the same choice twice', () => {
    const twins: Term[] = [
      ['cat', 'con mèo'],
      ['kitty', 'Con mèo '],
      ['bank', 'ngân hàng'],
      ['bank', 'bờ sông'],
      ['dog', 'con chó'],
      ['hound', 'con chó'],
    ].map(([term, definition], i) => ({ id: `w${i}`, term, definition, starred: false }))
    const types = { written: false, choice: true, trueFalse: true, matching: false }
    for (let round = 0; round < 40; round++) {
      for (const question of buildTest(twins, config({ questionCount: 6, types }))) {
        if (question.type === 'choice') {
          const shown = question.choices.map((c) => c.definition.trim().toLowerCase())
          expect(new Set(shown).size).toBe(shown.length)
          expect(question.choices.filter((c) => c.term === question.term.term)).toHaveLength(1)
        }
        if (question.type === 'trueFalse' && !question.isTrue) {
          const right = twins.filter((c) => c.term === question.prompt).map((c) => c.definition)
          expect(right).not.toContain(question.shown)
        }
      }
    }
  })

  it('asks in writing when every other card would be right too', () => {
    const same = Array.from({ length: 4 }, (_, i) => ({ id: `s${i}`, term: `t${i}`, definition: 'x', starred: false }))
    const types = { written: false, choice: true, trueFalse: false, matching: false }
    expect(buildTest(same, config({ types })).map((q) => q.type)).toEqual(Array(4).fill('written'))
  })

  it('returns nothing when no type is enabled or there are no terms', () => {
    expect(
      buildTest(terms, config({ types: { written: false, choice: false, trueFalse: false, matching: false } })),
    ).toEqual([])
    expect(buildTest([], config())).toEqual([])
  })
})

describe('askedOptions', () => {
  const card = (id: string, term: string, definition: string, reading?: string) => ({ id, term, definition, reading, starred: false })
  const set = {
    termLang: 'ja-JP',
    defLang: 'vi-VN',
    terms: [
      card('bridge', 'はし', 'cây cầu'),
      card('sticks', ' はし ', 'đôi đũa'),
      card('blank', 'はし', ' '),
      card('dog', '犬', 'con chó', 'いぬ'),
      card('big', '大きい', 'to', 'おおきい'),
      card('huge', '巨大', 'to', 'きょだい'),
    ],
  }
  const answer = (id: string, side: 'term' | 'definition', typed: string) => {
    const term = set.terms.find((t) => t.id === id)!
    const expected = side === 'term' ? term.definition : term.term
    return grade(typed, expected, true, askedOptions(set, term, side))
  }

  it('accepts what either card with the same prompt says', () => {
    expect(answer('bridge', 'term', 'cây cầu')).toBe('correct')
    expect(answer('bridge', 'term', 'đôi đũa')).toBe('correct')
    expect(answer('bridge', 'term', 'con chó')).toBe('incorrect')
    expect(answer('bridge', 'term', '')).toBe('incorrect')
    expect(answer('dog', 'term', 'cây cầu')).toBe('incorrect')
  })

  it('accepts the reading of the other card, not a mix of the two', () => {
    expect(answer('big', 'definition', '巨大')).toBe('correct')
    expect(answer('big', 'definition', 'きょだい')).toBe('correct')
    expect(answer('big', 'definition', 'いぬ')).toBe('incorrect')
  })
})
