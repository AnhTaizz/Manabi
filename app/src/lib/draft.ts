import type { ImportOptions } from './parseImport'
import type { StudySet, Term } from './types'

/**
 * Unsaved editor contents, kept for this tab only. Leaving the editor by a nav
 * link, the back button or a reload used to throw away everything typed.
 * sessionStorage rather than the database: a draft is not part of the library
 * and must not appear in a backup.
 *
 * Both the cards and the import box are stored under the set they belong to.
 */
export interface RemovedCard {
  term: Term
  index: number
  /** The card it followed, a better place to return to once others have moved. */
  after?: string
}

/** Which language selects the user has set, and which are still our guess. */
export interface LanguagesChosen {
  term: boolean
  definition: boolean
}

export interface Draft {
  set: StudySet
  chosen: LanguagesChosen
  removed: RemovedCard[]
}

export interface ImportBox {
  text: string
  options: ImportOptions
  /** What the box held before it was tidied, until it is edited again. */
  undo: { text: string; dropped: string[]; romaji?: boolean } | null
}

const draftKey = (id: string | undefined) => `manabi-draft:${id ?? 'new'}`
const importKey = (id: string | undefined) => `manabi-import:${id ?? 'new'}`

function read(key: string): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or blocked. Editing still works, there is just no draft.
  }
}

export function readDraft(id: string | undefined): Draft | null {
  const raw = read(draftKey(id)) as Partial<Draft> | StudySet | null
  if (!raw) return null
  // Drafts used to be the bare set; one may be waiting in an open tab.
  // Its languages may have been chosen, so they are not guessed over.
  const draft: Partial<Draft> =
    'terms' in raw ? { set: raw, chosen: { term: true, definition: true } } : raw
  if (!draft.set || !Array.isArray(draft.set.terms)) return null
  return {
    set: draft.set,
    chosen: draft.chosen ?? { term: false, definition: false },
    removed: draft.removed ?? [],
  }
}

export function writeDraft(id: string | undefined, draft: Draft): void {
  write(draftKey(id), draft)
}

export function readImport(id: string | undefined): ImportBox | null {
  const raw = read(importKey(id)) as Partial<ImportBox> | null
  if (!raw || typeof raw.text !== 'string' || !raw.options) return null
  return { text: raw.text, options: raw.options, undo: raw.undo ?? null }
}

export function writeImport(id: string | undefined, box: ImportBox | null): void {
  write(importKey(id), box)
}

/** Text left in the box of a new set stays with that set once it has an id. */
export function moveImport(from: string | undefined, to: string): void {
  if (from === to) return
  writeImport(to, readImport(from))
  writeImport(from, null)
}

export function clearDraft(id: string | undefined): void {
  write(draftKey(id), null)
}

/** Everything this tab holds on to: drafts, import boxes and unfinished tests. */
export function clearTabData(): void {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('manabi-')) sessionStorage.removeItem(key)
    }
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
