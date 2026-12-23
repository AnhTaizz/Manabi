import { db } from '../lib/db'
import { isComplete } from '../lib/complete'
import { tallyMastery } from '../lib/scheduler'
import type { Progress, SetId, StudySet } from '../lib/types'
import { listSets } from './sets'

export interface SetActivity {
  set: StudySet
  mastered: number
  learning: number
  known: number
  /** Cards with both sides, the ones that can be studied. */
  total: number
  /** When the set was last studied in any mode, or 0 if it never was. */
  lastStudied: number
}

/** Every set with what the recorded progress says about it. */
export async function listActivity(): Promise<SetActivity[]> {
  const [sets, progress, modeStats] = await Promise.all([
    listSets(),
    db.progress.toArray(),
    db.modeStats.toArray(),
  ])
  const lastStudied = new Map<SetId, number>()
  const seen = (id: SetId, at: number) =>
    lastStudied.set(id, Math.max(lastStudied.get(id) ?? 0, at))
  const bySet = new Map<SetId, Map<string, Progress>>()
  for (const row of progress) {
    seen(row.setId, row.lastSeen)
    if (!bySet.has(row.setId)) bySet.set(row.setId, new Map())
    bySet.get(row.setId)!.set(row.termId, row)
  }
  for (const row of modeStats) seen(row.setId, row.lastPlayed)

  return sets.map((set) => {
    const tally = tallyMastery(set.terms.filter(isComplete), bySet.get(set.id) ?? new Map())
    return {
      set,
      mastered: tally.mastered,
      learning: tally.learning,
      known: tally.known,
      total: tally.total,
      lastStudied: lastStudied.get(set.id) ?? 0,
    }
  })
}

/** Most recently touched first, whether that was studying or editing. */
export function byRecency(a: SetActivity, b: SetActivity): number {
  return Math.max(b.lastStudied, b.set.updatedAt) - Math.max(a.lastStudied, a.set.updatedAt)
}
