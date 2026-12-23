import type { SetId, TermId } from './types'

/**
 * The flashcard each set was left at, so a set too long for one sitting can be
 * continued tomorrow. A convenience of this browser, not part of the library:
 * it stays out of the database and out of backups.
 */
const PREFIX = 'manabi-place:'

export function readPlace(id: SetId): TermId | null {
  try {
    return localStorage.getItem(PREFIX + id)
  } catch {
    return null
  }
}

export function writePlace(id: SetId, termId: TermId | null): void {
  try {
    if (termId) localStorage.setItem(PREFIX + id, termId)
    else localStorage.removeItem(PREFIX + id)
  } catch {
    // Storage blocked or full. The deck simply starts at the first card.
  }
}

export function clearPlaces(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key)
    }
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
