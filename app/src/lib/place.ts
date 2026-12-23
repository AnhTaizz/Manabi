import type { SetId, TermId } from './types'

/**
 * The flashcard each set was left at, so a set too long for one sitting can be
 * continued tomorrow. A convenience of this browser, not part of the library:
 * it stays out of the database and out of backups.
 */
export interface Place {
  /** The card being studied, or null at the start of the deck. */
  at: TermId | null
  /** Where the user was before starting over, so that can be taken back. */
  before: TermId | null
}

const PREFIX = 'manabi-place:'
const START: Place = { at: null, before: null }

export function readPlace(id: SetId): Place {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(PREFIX + id)
    if (!raw) return START
    const place = JSON.parse(raw) as Partial<Place>
    return { at: place.at ?? null, before: place.before ?? null }
  } catch {
    // Not JSON: the bare card id that was stored at first.
    return raw ? { at: raw, before: null } : START
  }
}

export function writePlace(id: SetId, place: Place): void {
  try {
    if (place.at || place.before) localStorage.setItem(PREFIX + id, JSON.stringify(place))
    else localStorage.removeItem(PREFIX + id)
  } catch {
    // Storage blocked or full. The deck simply starts at the first card.
  }
}

export function clearPlace(id: SetId): void {
  writePlace(id, START)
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
