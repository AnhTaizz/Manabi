/**
 * Guesses the language of one side of a set from its letters. Only says so when
 * they settle it; null means "keep what is there".
 */
export type GuessedLanguage = 'ja-JP' | 'vi-VN' | 'en-US'

const KANA = /[\u3040-\u30ff]/
const KANA_OR_KANJI = /[\u3040-\u30ff\u4e00-\u9fff]/
/** Letters no other alphabet in the list uses. â, ê, ô, à and é are French too. */
export const VIETNAMESE = /[ăđơưĂĐƠƯ\u1ea0-\u1ef9]/

/** Anything but plain letters: an accent rules English out. */
const NOT_PLAIN = /[^a-z\p{P}\p{S}\p{Z}\p{N}\s]/iu
/** Without these a short plain word could as well be Vietnamese typed without its marks. */
const ENGLISH_WORD = /\b(?:the|of|and|with|that|which|is|for|or|someone|something)\b/i
const ENOUGH_FOR_ENGLISH = 4

export function guessLanguage(texts: readonly string[]): GuessedLanguage | null {
  const filled = texts.map((text) => text.trim().normalize('NFC')).filter(Boolean)
  if (filled.length === 0) return null
  const share = (test: (text: string) => boolean) => filled.filter(test).length / filled.length
  // "học sinh (学生)" is a Vietnamese explanation, not a Japanese word.
  if (share((text) => KANA_OR_KANJI.test(text) && !VIETNAMESE.test(text)) > 0.5) return 'ja-JP'
  if (share((text) => VIETNAMESE.test(text)) >= 0.25) return 'vi-VN'
  const english =
    filled.length >= ENOUGH_FOR_ENGLISH &&
    !filled.some((text) => NOT_PLAIN.test(text)) &&
    share((text) => ENGLISH_WORD.test(text)) >= 0.25
  return english ? 'en-US' : null
}

/**
 * The language a saved set should perhaps have, for the editor to offer. Never
 * English, whose letters prove little, nor Japanese over Chinese for characters
 * the two share.
 */
export function suggestLanguage(
  texts: readonly string[],
  current: string,
): GuessedLanguage | null {
  const guess = guessLanguage(texts)
  if (!guess || guess === 'en-US' || current.slice(0, 2) === guess.slice(0, 2)) return null
  if (current.startsWith('zh') && !texts.some((text) => KANA.test(text))) return null
  return guess
}
