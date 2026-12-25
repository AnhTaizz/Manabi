import { db } from '../lib/db'
import { clearPlace } from '../lib/place'
import { nextReview, type AnswerKind } from '../lib/schedule'
import { applyAnswer, emptyProgress, reviewOf } from '../lib/scheduler'
import type { ModeStats, Progress, SetId, StudyMode, TermId } from '../lib/types'

export async function loadProgress(setId: SetId): Promise<Map<TermId, Progress>> {
  const rows = await db.progress.where('setId').equals(setId).toArray()
  return new Map(rows.map((row) => [row.termId, row]))
}

const answered = (before: Progress, correct: boolean, kind: AnswerKind): Progress => ({
  ...applyAnswer(before, correct),
  review: nextReview(reviewOf(before), correct, kind),
})

/** `kind` decides whether a right answer can move the next review further away. */
export async function recordAnswer(
  setId: SetId,
  termId: TermId,
  correct: boolean,
  kind: AnswerKind = 'recognition',
): Promise<Progress> {
  const existing = (await db.progress.get([setId, termId])) ?? emptyProgress(setId, termId)
  const next = answered(existing, correct, kind)
  await db.progress.put(next)
  return next
}

/**
 * Replay an answer as correct from the state *before* it was graded, so
 * "I was right" erases the miss instead of stacking a promotion on top of
 * the demotion it just caused. Only typed answers can be overridden.
 */
export async function overrideAnswer(
  setId: SetId,
  termId: TermId,
  before: Progress | undefined,
): Promise<Progress> {
  const next = answered(before ?? emptyProgress(setId, termId), true, 'recall')
  await db.progress.put(next)
  return next
}

export async function setKnown(setId: SetId, termId: TermId, known: boolean): Promise<Progress> {
  const existing = (await db.progress.get([setId, termId])) ?? emptyProgress(setId, termId)
  const review = nextReview(reviewOf(existing), known, 'recall')
  const next: Progress = { ...existing, known, lastSeen: Date.now(), review }
  await db.progress.put(next)
  return next
}

export async function resetProgress(setId: SetId): Promise<void> {
  await db.progress.where('setId').equals(setId).delete()
  clearPlace(setId)
}

export async function loadModeStats(setId: SetId): Promise<Map<StudyMode, ModeStats>> {
  const rows = await db.modeStats.where('setId').equals(setId).toArray()
  return new Map(rows.map((row) => [row.mode, row]))
}

export async function recordModeStats(
  setId: SetId,
  mode: StudyMode,
  result: { ms?: number; score?: number },
): Promise<ModeStats> {
  const id = `${setId}:${mode}`
  const existing = await db.modeStats.get(id)
  const next: ModeStats = {
    id,
    setId,
    mode,
    plays: (existing?.plays ?? 0) + 1,
    lastPlayed: Date.now(),
    bestMs:
      result.ms === undefined
        ? existing?.bestMs
        : Math.min(result.ms, existing?.bestMs ?? Infinity),
    bestScore:
      result.score === undefined
        ? existing?.bestScore
        : Math.max(result.score, existing?.bestScore ?? -Infinity),
  }
  await db.modeStats.put(next)
  return next
}
