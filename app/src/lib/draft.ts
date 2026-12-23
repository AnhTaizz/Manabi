import type { StudySet } from './types'

/**
 * Unsaved editor contents, kept for this tab only. Leaving the editor by a nav
 * link, the back button or a reload used to throw away everything typed.
 * sessionStorage rather than the database: a draft is not part of the library
 * and must not appear in a backup.
 */
const key = (id: string | undefined) => `manabi-draft:${id ?? 'new'}`

export function readDraft(id: string | undefined): StudySet | null {
  try {
    const raw = sessionStorage.getItem(key(id))
    const draft = raw ? (JSON.parse(raw) as StudySet) : null
    return draft && Array.isArray(draft.terms) ? draft : null
  } catch {
    return null
  }
}

export function writeDraft(id: string | undefined, set: StudySet): void {
  try {
    sessionStorage.setItem(key(id), JSON.stringify(set))
  } catch {
    // Storage full or blocked. Editing still works, there is just no draft.
  }
}

export function clearDraft(id: string | undefined): void {
  try {
    sessionStorage.removeItem(key(id))
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
