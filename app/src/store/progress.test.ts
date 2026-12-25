import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../lib/db'
import { dayOf } from '../lib/schedule'
import { loadModeStats, loadProgress, overrideAnswer, recordAnswer, recordModeStats, resetProgress, setKnown } from './progress'

beforeEach(async () => {
  await Promise.all([db.progress.clear(), db.modeStats.clear()])
})

describe('recordAnswer', () => {
  it('creates progress on first answer and accumulates after', async () => {
    expect((await recordAnswer('s1', 't1', true)).box).toBe(1)
    expect((await recordAnswer('s1', 't1', true)).box).toBe(2)
    const stored = await loadProgress('s1')
    expect(stored.get('t1')?.correct).toBe(2)
    expect(stored.get('t1')?.seen).toBe(2)
  })

  it('keeps progress per set', async () => {
    await recordAnswer('s1', 't1', true)
    await recordAnswer('s2', 't1', true)
    expect((await loadProgress('s1')).size).toBe(1)
    expect((await loadProgress('s2')).size).toBe(1)
  })
})

describe('setKnown', () => {
  it('records the flashcards bucket without touching the box', async () => {
    await recordAnswer('s1', 't1', true)
    const next = await setKnown('s1', 't1', true)
    expect(next.known).toBe(true)
    expect(next.box).toBe(1)
  })
})

describe('resetProgress', () => {
  it('clears only the given set', async () => {
    await recordAnswer('s1', 't1', true)
    await recordAnswer('s2', 't1', true)
    await resetProgress('s1')
    expect((await loadProgress('s1')).size).toBe(0)
    expect((await loadProgress('s2')).size).toBe(1)
  })
})

describe('recordModeStats', () => {
  it('keeps the lowest time and the highest score', async () => {
    await recordModeStats('s1', 'match', { ms: 9000 })
    await recordModeStats('s1', 'match', { ms: 12000 })
    const stats = await loadModeStats('s1')
    expect(stats.get('match')?.bestMs).toBe(9000)
    expect(stats.get('match')?.plays).toBe(2)

    await recordModeStats('s1', 'test', { score: 60 })
    await recordModeStats('s1', 'test', { score: 90 })
    expect((await loadModeStats('s1')).get('test')?.bestScore).toBe(90)
  })
})

describe('review schedule', () => {
  const noon = (date: string) => new Date(`${date}T12:00:00`)
  const day = (date: string) => dayOf(noon(date).getTime())

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(noon('2026-01-01'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('masters a card in one sitting but still brings it back tomorrow', async () => {
    for (let i = 0; i < 3; i++) await recordAnswer('s1', 't1', true, 'recall')
    const row = await recordAnswer('s1', 't1', true, 'recall')
    expect(row.status).toBe('mastered')
    expect(row.review?.due).toBe(day('2026-01-02'))
  })

  it('moves on for a typed answer, not for a picked one', async () => {
    await recordAnswer('s1', 't1', true, 'recall')
    vi.setSystemTime(noon('2026-01-02'))
    expect((await recordAnswer('s1', 't1', true)).review?.due).toBe(day('2026-01-02'))
    expect((await recordAnswer('s1', 't1', true, 'recall')).review?.due).toBe(day('2026-01-05'))
  })

  it('takes a flashcard verdict as a recall and leaves the box alone', async () => {
    await setKnown('s1', 't1', true)
    vi.setSystemTime(noon('2026-01-02'))
    const known = await setKnown('s1', 't1', true)
    expect(known.review?.due).toBe(day('2026-01-05'))
    expect(known.box).toBe(0)
    expect((await setKnown('s1', 't1', false)).review?.due).toBe(day('2026-01-03'))
  })

  it('puts the schedule back when a miss is overridden', async () => {
    const before = {
      ...(await recordAnswer('s1', 't1', true, 'recall')),
      review: { step: 3, due: day('2026-01-20'), last: day('2026-01-06') },
    }
    await db.progress.put(before)
    vi.setSystemTime(noon('2026-01-20'))
    expect((await recordAnswer('s1', 't1', false, 'recall')).review?.step).toBe(0)
    const fixed = await overrideAnswer('s1', 't1', before)
    expect(fixed.review).toMatchObject({ step: 4, due: day('2026-02-19') })
    expect(fixed.review?.log?.at(-1)).toEqual([day('2026-01-20'), 1])
  })

  it('continues from what older progress says', async () => {
    const { review: _none, ...old } = await recordAnswer('s1', 't1', true, 'recall')
    await db.progress.put({ ...old, box: 4, status: 'mastered', lastSeen: noon('2025-12-25').getTime() })
    // Box 4 waits 14 days, until 8 January.
    expect((await recordAnswer('s1', 't1', true, 'recall')).review?.due).toBe(day('2026-01-08'))
    vi.setSystemTime(noon('2026-01-08'))
    expect((await recordAnswer('s1', 't1', true, 'recall')).review?.due).toBe(day('2026-02-07'))
  })
})
