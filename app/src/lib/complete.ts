import type { Term } from './types'

/** Both sides filled in. A card missing one cannot be asked or answered. */
export function isComplete(term: Pick<Term, 'term' | 'definition'>): boolean {
  return term.term.trim() !== '' && term.definition.trim() !== ''
}
