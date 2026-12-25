import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { db } from '../lib/db'
import { wipeLibrary } from '../lib/backup'
import { saveQuestionBankWithQuestions, listBankQuestions } from './questionBanks'
import {
  createExamSession,
  saveExamSession,
  submitExamSession,
} from './examSessions'
import { selectExamQuestions } from '../lib/examEngine'
import MockExam from '../routes/exam/MockExam'

beforeEach(async () => {
  await wipeLibrary()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function setupTimedSession(durationMinutes = 1) {
  const bank = await saveQuestionBankWithQuestions(
    { id: 'b-dl', title: 'Deadline Bank' },
    [
      {
        id: 'q1',
        originalIndex: 1,
        type: 'single_choice',
        prompt: 'Q1',
        options: [
          { id: 'opt-0', content: 'Right1' },
          { id: 'opt-1', content: 'Wrong1' },
        ],
        correctOptionIds: ['opt-0'],
      },
      {
        id: 'q2',
        originalIndex: 2,
        type: 'single_choice',
        prompt: 'Q2',
        options: [
          { id: 'opt-0', content: 'Right2' },
          { id: 'opt-1', content: 'Wrong2' },
        ],
        correctOptionIds: ['opt-0'],
      },
    ],
  )
  const qs = await listBankQuestions('b-dl')
  const { snapshots } = selectExamQuestions(qs, new Map(), {
    scope: 'all',
    shuffleQuestions: false,
    shuffleOptions: false,
  })
  return createExamSession({
    bank,
    mode: 'exam',
    questions: snapshots,
    showExplanation: false,
    durationMinutes,
  })
}

describe('R02: strict deadline integrity (all 10 scenarios)', () => {
  it('1-5: accepts -100ms before deadline; rejects 0ms, +100ms, +1s, +3s after deadline', async () => {
    let clock = 1_700_000_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => clock)

    const s = await setupTimedSession(1)
    const deadline = s.deadlineAt! // clock + 60_000

    // 1. -100ms before deadline -> ACCEPTED
    clock = deadline - 100
    const rBefore = await saveExamSession(
      {
        ...s,
        answers: { q1: ['opt-0'] },
        answerTimestamps: { q1: deadline - 100 },
      },
      { actionAt: deadline - 100 },
    )
    expect(rBefore.ok).toBe(true)
    const latest = rBefore.ok ? rBefore.session : s

    // 2. At exact deadline (0ms) -> REJECTED
    clock = deadline
    const rAt = await saveExamSession({ ...latest, answers: { ...latest.answers, q2: ['opt-0'] } })
    expect(rAt.ok).toBe(false)
    if (!rAt.ok && !rAt.conflict) expect(rAt.reason).toBe('expired')

    // 3. +100ms after deadline -> REJECTED (no 2000ms loophole!)
    clock = deadline + 100
    const r100 = await saveExamSession({ ...latest, answers: { ...latest.answers, q2: ['opt-0'] } })
    expect(r100.ok).toBe(false)
    if (!r100.ok && !r100.conflict) expect(r100.reason).toBe('expired')

    // 4. +1s after deadline -> REJECTED
    clock = deadline + 1000
    const r1s = await saveExamSession({ ...latest, answers: { ...latest.answers, q2: ['opt-0'] } })
    expect(r1s.ok).toBe(false)

    // 5. +3s after deadline -> REJECTED
    clock = deadline + 3000
    const r3s = await saveExamSession({ ...latest, answers: { ...latest.answers, q2: ['opt-0'] } })
    expect(r3s.ok).toBe(false)
  })

  it('6. preserves an answer clicked 100ms before deadline even if IndexedDB write lags 3s', async () => {
    let clock = 1_700_000_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => clock)

    const s = await setupTimedSession(1)
    const deadline = s.deadlineAt!
    const clickAt = deadline - 100

    // IDB write executes 3 seconds later (deadline + 2900ms)
    clock = deadline + 2900
    const rLag = await saveExamSession(
      {
        ...s,
        answers: { q1: ['opt-0'] },
        answerTimestamps: { q1: clickAt },
      },
      { actionAt: clickAt },
    )
    expect(rLag.ok).toBe(true)

    const attempt = await submitExamSession(s.id, {
      local: rLag.ok ? rLag.session : s,
      merge: true,
    })
    expect(attempt.correct).toBe(1)
    expect(attempt.completedAt).toBe(deadline)
    expect(attempt.durationMs).toBe(60_000)
  })

  it('7. rejected expired draft is NEVER resurrected via submitExamSession({ local })', async () => {
    let clock = 1_700_000_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => clock)

    const s = await setupTimedSession(1)
    const deadline = s.deadlineAt!

    // User attempts to answer AFTER deadline (rejected by saveExamSession)
    clock = deadline + 1500
    const expiredDraft = {
      ...s,
      answers: { q1: ['opt-0'] },
      answerTimestamps: { q1: deadline + 1500 },
    }
    const rExp = await saveExamSession(expiredDraft, { actionAt: deadline + 1500 })
    expect(rExp.ok).toBe(false)

    // Even if caller passes expiredDraft as `local` to submitExamSession, it MUST be stripped!
    const attempt = await submitExamSession(s.id, { local: expiredDraft, merge: true })
    expect(attempt.correct).toBe(0)
    expect(attempt.unanswered).toBe(2)
  })

  it('8. background tab returning after deadline auto-submits and caps durationMs', async () => {
    const s = await setupTimedSession(1)
    const now = Date.now()
    // Move deadline to 2 seconds in the past to simulate returning from background
    await db.examSessions.put({
      ...s,
      startedAt: now - 62_000,
      deadlineAt: now - 2000,
    })

    render(
      <MemoryRouter initialEntries={['/bank/b-dl/exam']}>
        <Routes>
          <Route path="/bank/:id/exam" element={<MockExam />} />
          <Route path="/bank/:id/result/:attemptId" element={<div>DONE_BG</div>} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('DONE_BG')
    const attempts = await db.examAttempts.toArray()
    expect(attempts).toHaveLength(1)
    expect(attempts[0].durationMs).toBe(60_000)
  })

  it('9 & 10. two tabs with different pre-deadline answers merge cleanly; concurrent manual + auto submit creates 1 attempt', async () => {
    let clock = 1_700_000_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => clock)

    const s = await setupTimedSession(1)
    const deadline = s.deadlineAt!

    // Tab A saves q1 before deadline
    clock = deadline - 5000
    const tabA = await saveExamSession(
      { ...s, answers: { q1: ['opt-0'] }, answerTimestamps: { q1: deadline - 5000 } },
      { actionAt: deadline - 5000 },
    )
    expect(tabA.ok).toBe(true)

    // Tab B (stale revision) answered q2 before deadline
    const tabBLocal = {
      ...s,
      answers: { q2: ['opt-0'] },
      answerTimestamps: { q2: deadline - 2000 },
    }

    // Time expires; concurrent manual + auto submit
    clock = deadline + 500
    const [a1, a2] = await Promise.all([
      submitExamSession(s.id, { local: tabBLocal, merge: true }),
      submitExamSession(s.id, { merge: true }),
    ])
    expect(a1.id).toBe(a2.id)
    expect(a1.correct).toBe(2)
    expect(a1.completedAt).toBe(deadline)
    expect(a1.durationMs).toBe(60_000)
    expect(await db.examAttempts.count()).toBe(1)
  })

  it('UI rejects click right after deadline without mutating answers', async () => {
    const s = await setupTimedSession(1)
    const deadline = Date.now() + 200
    await db.examSessions.put({ ...s, deadlineAt: deadline })

    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(
      <MemoryRouter initialEntries={['/bank/b-dl/exam']}>
        <Routes>
          <Route path="/bank/:id/exam" element={<MockExam />} />
          <Route path="/bank/:id/result/:attemptId" element={<div>EXPIRED_UI</div>} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('Q1')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250)
    })
    const btnA = screen.queryByRole('button', { name: /A\./ })
    if (btnA) fireEvent.click(btnA)
    await screen.findByText('EXPIRED_UI')
    const attempts = await db.examAttempts.toArray()
    expect(attempts).toHaveLength(1)
    expect(attempts[0].correct).toBe(0)
  })
})
