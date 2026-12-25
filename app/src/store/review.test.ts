import { beforeEach, expect, it } from 'vitest'
import { db } from '../lib/db'
import { dayOf } from '../lib/schedule'
import { emptyProgress } from '../lib/scheduler'
import { clearDb, seedSet } from '../test/helpers'
import { loadReviewPlan } from './review'

const NOW = new Date('2026-06-10T12:00:00').getTime()
const TODAY = dayOf(NOW)

beforeEach(async () => {
  await clearDb()
})

const card = (id: string, definition = `nghĩa ${id}`) => ({ id, term: id, definition, starred: false })
const studied = (setId: string, termId: string, step: number, due: number) =>
  db.progress.put({
    ...emptyProgress(setId, termId),
    seen: 1,
    lastSeen: NOW,
    review: { step, due, last: due - 1 },
  })
const ids = async () => (await loadReviewPlan(NOW)).due.map((d) => `${d.set.id}/${d.term.id}`)

it('gathers due cards from every set, the latest for their interval first', async () => {
  await seedSet({ id: 'a', terms: [card('a1'), card('a2'), card('a3'), card('a4')] })
  await seedSet({ id: 'b', terms: [card('b1')] })
  await studied('a', 'a1', 5, TODAY - 10)
  await studied('a', 'a2', 0, TODAY)
  await studied('a', 'a3', 0, TODAY + 1)
  await studied('b', 'b1', 0, TODAY - 3)
  expect(await ids()).toEqual(['b/b1', 'a/a1', 'a/a2'])
  expect((await loadReviewPlan(NOW)).tomorrow).toBe(1)
})

it('leaves out new, unfinished and deleted cards', async () => {
  await seedSet({ id: 'a', terms: [card('new'), card('half', ' '), card('ok')] })
  for (const id of ['half', 'gone', 'ok']) await studied('a', id, 0, TODAY)
  await studied('deleted-set', 'x', 0, TODAY)
  expect(await ids()).toEqual(['a/ok'])
})

it('spreads out progress from before there were schedules', async () => {
  await seedSet({ id: 'a', terms: [card('weak'), card('strong'), card('flipped')] })
  const lastSeen = new Date('2026-06-05T12:00:00').getTime()
  await db.progress.bulkPut([
    { ...emptyProgress('a', 'weak'), box: 1, seen: 1, lastSeen },
    { ...emptyProgress('a', 'strong'), box: 5, seen: 9, lastSeen },
    { ...emptyProgress('a', 'flipped'), known: true, lastSeen },
  ])
  expect((await ids()).sort()).toEqual(['a/flipped', 'a/weak'])
  // Looking does not write anything.
  expect((await db.progress.toArray()).some((row) => row.review)).toBe(false)
})
