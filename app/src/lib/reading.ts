import type { StudySet, Term } from './types'

type Side = 'term' | 'definition'
type Languages = Pick<StudySet, 'termLang' | 'defLang'>

const HAS_KANA = /[\u3040-\u30ff]/
const ONLY_KANA = /^[\u3040-\u30ff\s、・/（）()~〜]+$/
/** /kæt/, or letters found only in transcriptions. */
const TRANSCRIPTION = /^\/.+\/$|[ˈˌːəɪʊæʃʒθðŋɔɑʌɜɒ]/

/** The side a reading belongs to: the Japanese one, else the term. */
export const readingSide = ({ termLang, defLang }: Languages): Side =>
  defLang.startsWith('ja') && !termLang.startsWith('ja') ? 'definition' : 'term'

/** What to read aloud. A voice can pick the wrong reading of a kanji, kana leave no choice. */
export function spokenText(set: Languages, term: Term, side: Side): string {
  const { reading } = term
  if (!reading || side !== readingSide(set) || !HAS_KANA.test(reading)) return term[side]
  return reading.split(/[、,;/]/)[0]
}

/**
 * Which of three pasted columns holds readings: the second in "学校, がっこう,
 * trường học", the third in "school, trường học, /skuːl/". Null when neither
 * looks like it, so an example sentence is never taken for a reading.
 */
export function readingColumn(rows: readonly (readonly string[])[]): 1 | 2 | null {
  const looksRight = (column: 1 | 2) => {
    const cells = rows.filter((row) => row.length === 3 && row[column].trim() !== '')
    const readings = cells.filter(
      (row) => ONLY_KANA.test(row[column]) || TRANSCRIPTION.test(row[column]),
    )
    return cells.length > 0 && readings.length >= cells.length * 0.8
  }
  return looksRight(1) ? 1 : looksRight(2) ? 2 : null
}

/** Without the key at all when there is no reading, like every card saved before there were any. */
export function withReading<T extends { reading?: unknown }>(card: T): T {
  const { reading, ...rest } = card
  const text = typeof reading === 'string' ? reading.trim() : ''
  return (text ? { ...rest, reading: text } : rest) as T
}
