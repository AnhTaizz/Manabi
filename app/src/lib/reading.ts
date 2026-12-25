import type { StudySet, Term } from './types'

type Side = 'term' | 'definition'
type Languages = Pick<StudySet, 'termLang' | 'defLang'>

const HAS_KANA = /[\u3040-\u30ff]/
const ONLY_KANA = /^[\u3040-\u30ff\s、・/（）()~〜]+$/
/** /kæt/, or letters found only in transcriptions. */
const TRANSCRIPTION = /^\/.+\/$|[ˈˌːəɪʊæʃʒθðŋɔɑʌɜɒ]/

const READING = new RegExp(`${ONLY_KANA.source}|${TRANSCRIPTION.source}`)
const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff々]/
/** gakkou, Tōkyō, shin'you, matcha: nothing but Japanese syllables in Latin letters. */
const ROMAJI =
  /^(?=.*[a-zāīūēōâîûêô])(?:(?:([kstpgdbzj])(?=\1)|t(?=ch))?(?:sh|ch|ts|[kgnhbpmr]y|[kgszjtdnhfbpmyrw])?[aiueoāīūēōâîûêô]|n(?![aiueoāīūēō])|m(?=[bpm])|['’\s~・/,().-])+$/i

/** The side a reading belongs to: the Japanese one, else the term. */
export const readingSide = ({ termLang, defLang }: Languages): Side =>
  defLang.startsWith('ja') && !termLang.startsWith('ja') ? 'definition' : 'term'

/** What to read aloud. A voice can pick the wrong reading of a kanji, kana leave no choice. */
export function spokenText(set: Languages, term: Term, side: Side): string {
  const { reading } = term
  if (!reading || side !== readingSide(set) || !HAS_KANA.test(reading)) return term[side]
  return reading.split(/[、,;/]/)[0]
}

const mostly = (rows: readonly (readonly string[])[], column: number, pattern: RegExp) => {
  const cells = rows.map((row) => row[column].trim()).filter(Boolean)
  return cells.length > 0 && cells.filter((cell) => pattern.test(cell)).length >= cells.length * 0.8
}

/**
 * Which of three pasted columns holds readings: the second in "学校, がっこう,
 * trường học", the third in "school, trường học, /skuːl/". Null when neither
 * looks like it, so an example sentence is never taken for a reading.
 */
export function readingColumn(rows: readonly (readonly string[])[]): 1 | 2 | null {
  const cards = rows.filter((row) => row.length === 3)
  if (mostly(cards, 1, READING)) return 1
  if (mostly(cards, 2, READING)) return 2
  // Meanings can be spelled like romaji too, so one row is not enough to go by.
  if (cards.length < 2 || !mostly(cards, 0, JAPANESE)) return null
  if (cards.some((row) => !row[1].trim() || !row[2].trim())) return null
  const [second, third] = [mostly(cards, 1, ROMAJI), mostly(cards, 2, ROMAJI)]
  // Both look Japanese when the meanings do too, like "cha" and "ba": no telling which.
  return second === third ? null : second ? 1 : 2
}

/**
 * The column to leave out of "学校, がっこう, gakkou, trường học". Kana say how a
 * word is read and can be typed as the answer, so romaji beside them add nothing.
 */
export function romajiColumn(rows: readonly (readonly string[])[]): number | null {
  const cards = rows.filter((row) => row.length === 4)
  if (cards.length === 0 || cards.length < rows.length * 0.8 || !mostly(cards, 0, JAPANESE)) return null
  const others = [1, 2, 3]
  const kana = others.find((column) => mostly(cards, column, ONLY_KANA))
  const romaji = others.filter((column) => column !== kana && mostly(cards, column, ROMAJI))
  return kana !== undefined && romaji.length === 1 ? romaji[0] : null
}

/** Without the key at all when there is no reading, like every card saved before there were any. */
export function withReading<T extends { reading?: unknown }>(card: T): T {
  const { reading, ...rest } = card
  const text = typeof reading === 'string' ? reading.trim() : ''
  return (text ? { ...rest, reading: text } : rest) as T
}
