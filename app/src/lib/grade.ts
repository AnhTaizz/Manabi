import { VIETNAMESE } from './language'
import { readingSide } from './reading'
import type { StudySet, Term } from './types'

export type Grade = 'correct' | 'typo' | 'incorrect'

const ARTICLES = /^(a|an|the|el|la|los|las|le|les|un|una|der|die|das|il|lo)\s+/i
const PUNCTUATION = /[.,/#!$%^&*;:{}=\-_`~()[\]"'?¿¡!·。、，；：・〜…「」『』【】〔〕]/g
const KANA = /[\u3040-\u30ff]/
export const KANJI = /[\u3400-\u9fff々]/
const CJK = /[\u3040-\u30ff\u3400-\u9fff々]/
/** What a Japanese keyboard types at full width: ＡＢＣ（）， and the space. */
const FULL_WIDTH = /[\uff01-\uff9f\u3000]+/g
const MARKS = /[\u0300-\u036f]/g
/** Huyền, sắc, ngã, hỏi, nặng. */
const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g

export interface GradeOptions {
  /** Language of the expected answer. */
  lang?: string
  /** How the expected answer is read, such as がっこう for 学校. */
  reading?: string
  /** An answer written in kanji has to be typed in kanji. */
  kanjiOnly?: boolean
  /** Other answers that are just as right, see `askedOptions`. */
  others?: { text: string; reading?: string }[]
}

/** What grading should know about one side of a card. */
export function answerOptions(
  set: Pick<StudySet, 'termLang' | 'defLang'>,
  term: Term,
  side: 'term' | 'definition',
): GradeOptions {
  return {
    lang: side === 'term' ? set.termLang : set.defLang,
    reading: side === readingSide(set) ? term.reading : undefined,
  }
}

const halfWidth = (value: string) => value.replace(FULL_WIDTH, (run) => run.normalize('NFKC'))

/** In Vietnamese a mark makes another word: ma, má and mạ. */
const marksMatter = (expected: string, lang?: string) =>
  lang?.startsWith('vi') === true || VIETNAMESE.test(expected.normalize('NFC'))

/**
 * Hòa and hoà are the same word written two ways, so each tone moves to the end
 * of its syllable.
 */
const toneLast = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\S+/g, (word) => word.replace(TONES, '') + (word.match(TONES) ?? []).join(''))

/** Case, punctuation and whitespace insensitive form of an answer; accents too unless kept. */
export function normalize(value: string, keepMarks = false): string {
  const bare = halfWidth(value)
    .toLowerCase()
    .normalize('NFC')
    .replace(PUNCTUATION, ' ')
    .replace(/\s+/g, ' ')
    // Japanese is written without spaces, wherever a note or a comma stood.
    .replace(/([\u3040-\u30ff\u3400-\u9fff々]) (?=[\u3040-\u30ff\u3400-\u9fff々])/g, '$1')
    .trim()
  // Back together at the end: split apart, が would be か and one more character.
  return (keepMarks ? toneLast(bare) : bare.normalize('NFD').replace(MARKS, '')).normalize('NFC')
}

/** Drop a leading article: "the mitochondria" -> "mitochondria". */
function stripArticle(value: string): string {
  return value.replace(ARTICLES, '').trim()
}

/**
 * Split an accepted answer into the alternatives a user may type.
 * "cat/kitty (feline)" accepts "cat", "kitty", "feline" and the whole string.
 */
export function acceptedAnswers(
  expected: string,
  { lang, reading, kanjiOnly }: GradeOptions = {},
): string[] {
  const keepMarks = marksMatter(expected, lang)
  const out = new Set<string>()
  const add = (v: string) => {
    const n = normalize(v, keepMarks)
    if (!n) return
    out.add(n)
    // "an toàn" does not start with an English article.
    if (!keepMarks) out.add(stripArticle(n))
  }

  add(expected)

  // Parenthesised and bracketed hints are optional, and also valid alone.
  const text = halfWidth(expected).replace(/[【〔]/g, '(').replace(/[】〕]/g, ')')
  const withoutParens = text.replace(/[([{][^)\]}]*[)\]}]/g, ' ')
  add(withoutParens)
  for (const m of text.matchAll(/[([{]([^)\]}]*)[)\]}]/g)) {
    // In 食(た)べる and (お)茶 the brackets hold a part of the word, not another answer.
    const next = text[m.index + m[0].length] ?? ''
    if (!CJK.test(next)) add(m[1])
  }

  // Slash / comma / semicolon separated alternatives.
  for (const part of withoutParens.split(/[/;,、]|\bor\b/i)) add(part)

  if (reading && KANA.test(reading) && CJK.test(expected)) {
    for (const part of halfWidth(reading).split(/[/;,、]/)) add(part)
  }

  const answers = [...out].filter(Boolean)
  const inKanji = answers.filter((answer) => KANJI.test(answer))
  return kanjiOnly && inKanji.length > 0 ? inKanji : answers
}

/** Levenshtein distance, capped for early exit. */
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  if (Math.abs(a.length - b.length) > max) return max + 1

  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const curr = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
      rowMin = Math.min(rowMin, curr[j])
    }
    if (rowMin > max) return max + 1
    prev = curr
  }
  return prev[b.length]
}

/** How many single-character mistakes are forgiven in an answer. */
function typoBudget(answer: string): number {
  // One kana or kanji off is another word: おばさん and おばあさん.
  if (CJK.test(answer)) return 0
  const { length } = answer.normalize('NFD').replace(MARKS, '')
  if (length <= 3) return 0
  if (length <= 6) return 1
  if (length <= 12) return 2
  return 3
}

function gradeOne(
  input: string,
  expected: string,
  allowTypos: boolean,
  options: GradeOptions,
): Grade {
  const keepMarks = marksMatter(expected, options.lang)
  const typed = normalize(input, keepMarks)
  if (!typed) return 'incorrect'
  if (input.trim() === expected.trim()) return 'correct'

  const candidates = acceptedAnswers(expected, options)
  const bare = keepMarks ? typed : stripArticle(typed)
  if (candidates.includes(typed) || candidates.includes(bare)) return 'correct'

  if (!allowTypos) return 'incorrect'

  for (const candidate of candidates) {
    const budget = typoBudget(candidate)
    if (budget === 0) continue
    // Only the marks of a single syllable differ, as in nghỉ and nghĩ: another word.
    if (!candidate.includes(' ') && normalize(candidate) === normalize(bare)) continue
    if (levenshtein(bare, candidate, budget) <= budget) return 'typo'
  }
  return 'incorrect'
}

/**
 * The single source of truth for "did they get it right?".
 * Every study mode calls this so grading never drifts between modes.
 */
export function grade(
  input: string,
  expected: string,
  allowTypos = true,
  options: GradeOptions = {},
): Grade {
  const own = gradeOne(input, expected, allowTypos, options)
  if (own === 'correct' || !options.others?.length) return own
  const grades = options.others.map(({ text, reading }) =>
    gradeOne(input, text, allowTypos, { ...options, reading }),
  )
  return grades.includes('correct') ? 'correct' : grades.includes('typo') ? 'typo' : own
}

/** Character-level diff used by Spell to highlight where it went wrong. */
export interface DiffChar {
  char: string
  ok: boolean
}

export function diffChars(input: string, expected: string, lang?: string): DiffChar[] {
  const keepMarks = marksMatter(expected, lang)
  const answer = [...expected.normalize('NFC')]
  return [...input.normalize('NFC')].map((char, i) => ({
    char,
    ok: normalize(char, keepMarks) === normalize(answer[i] ?? '', keepMarks),
  }))
}
