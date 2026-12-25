import type { TestQuestion } from './buildTest'
import type { SetId, Term } from './types'

/**
 * A test in progress, kept for this tab only. The phone's back gesture and a
 * reload both leave the page without asking, and used to take every answer with
 * them.
 */
export interface TestSession {
  questions: TestQuestion[]
  answers: Record<string, string>
  matches: Record<string, string>
}

const key = (id: SetId) => `manabi-test:${id}`

/** Questions with an answer. A matching question counts once every row has one. */
export function countAnswered({ questions, answers, matches }: TestSession): number {
  return questions.filter((q) =>
    q.type === 'matching'
      ? q.prompts.every((p) => matches[`${q.id}:${p.id}`])
      : answers[q.id] !== undefined && answers[q.id] !== '',
  ).length
}

/** Questions hold copies of the cards, so an edited set makes a test stale. */
const signature = (terms: readonly Term[]) =>
  JSON.stringify(terms.map((term) => [term.id, term.term, term.definition, ...(term.reading ? [term.reading] : [])]))

export function readTest(id: SetId, terms: readonly Term[]): TestSession | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(id)) ?? 'null') as
      | (TestSession & { cards: string })
      | null
    if (!saved || saved.cards !== signature(terms) || !Array.isArray(saved.questions)) return null
    return { questions: saved.questions, answers: saved.answers, matches: saved.matches }
  } catch {
    return null
  }
}

/** A test is waiting, but the cards it asks about have changed since. */
export function hasOutdatedTest(id: SetId, terms: readonly Term[]): boolean {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(id)) ?? 'null') as { cards?: string } | null
    return saved !== null && saved.cards !== signature(terms)
  } catch {
    return false
  }
}

export function writeTest(id: SetId, terms: readonly Term[], session: TestSession): void {
  try {
    sessionStorage.setItem(key(id), JSON.stringify({ ...session, cards: signature(terms) }))
  } catch {
    // Storage full or blocked. The test still works, it just cannot be resumed.
  }
}

export function clearTest(id: SetId): void {
  try {
    sessionStorage.removeItem(key(id))
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
