import type { StudySet } from './types'

/**
 * Lowercase, with Vietnamese and other Latin accents removed. Japanese voicing
 * marks sit outside the stripped range and are kept, so か never matches が. Used for finding things only: grading has its own rules.
 */
export function fold(value: string): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    // Back together: split apart, が would contain か.
    .normalize('NFC')
    .toLowerCase()
}

/**
 * Builds a matcher for a search box. Typing without accents finds accented
 * text, which is how people search in Vietnamese; typing accents asks for that
 * exact spelling.
 */
export function matcher(query: string): (text: string) => boolean {
  const exact = query.trim().normalize('NFC').toLowerCase()
  if (!exact) return () => true
  const folded = fold(exact)
  const plain = folded === exact
  return (text) =>
    plain ? fold(text).includes(folded) : text.normalize('NFC').toLowerCase().includes(exact)
}

export function filterSets(sets: readonly StudySet[], query: string): StudySet[] {
  const matches = matcher(query)
  return sets.filter(
    (set) =>
      matches(set.title) ||
      matches(set.description) ||
      set.terms.some((term) => matches(term.term) || matches(term.definition) || matches(term.reading ?? '')),
  )
}
