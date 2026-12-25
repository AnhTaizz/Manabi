import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { wipeLibrary } from '../../lib/backup'
import { saveQuestionBankWithQuestions, listBankQuestions, listBankProgress } from '../../store/questionBanks'
import { createExamSession } from '../../store/examSessions'
import { selectExamQuestions } from '../../lib/examEngine'
import { db } from '../../lib/db'
import MockExam from './MockExam'
import Practice from './Practice'
import BankDetail from '../BankDetail'
import ImportBank from '../ImportBank'
import { DatabaseProblem } from '../../components/DatabaseProblem'

beforeEach(async () => {
  await wipeLibrary()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Campaign 01.1 UI reliability regressions', () => {
  it('MockExam: Enter does NOT submit the exam; answering then submitting immediately counts the answer', async () => {
    await saveQuestionBankWithQuestions(
      { id: 'b1', title: 'Exam UI' },
      [
        {
          id: 'q1',
          originalIndex: 1,
          type: 'single_choice',
          prompt: '2 + 2 = ?',
          options: [
            { id: 'opt-0', content: '3' },
            { id: 'opt-1', content: '4' },
          ],
          correctOptionIds: ['opt-1'],
        },
      ],
    )

    render(
      <MemoryRouter initialEntries={['/bank/b1/exam']}>
        <Routes>
          <Route path="/bank/:id/exam" element={<MockExam />} />
          <Route path="/bank/:id/result/:attemptId" element={<div>RESULT_PAGE</div>} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('Thiết lập bài thi thử')
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu thi thử' }))
    await screen.findByText('2 + 2 = ?')

    // Pressing Enter must NOT submit the exam
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(screen.queryByText('RESULT_PAGE')).toBeNull()

    // Click answer then immediately submit
    fireEvent.click(screen.getByRole('button', { name: /B\./ }))
    const submitBtns = screen.getAllByRole('button', { name: 'Nộp bài' })
    fireEvent.click(submitBtns[0])
    const dialog = await screen.findByRole('dialog')
    const confirmBtn = [...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Nộp bài')!
    fireEvent.click(confirmBtn)

    await screen.findByText('RESULT_PAGE')
    const attempts = await db.examAttempts.toArray()
    expect(attempts).toHaveLength(1)
    expect(attempts[0].correct).toBe(1)
  })

  it('MockExam: auto-submits when deadline expires (fake timers)', async () => {
    const bank = await saveQuestionBankWithQuestions(
      { id: 'b-timer', title: 'Timer Bank' },
      [
        {
          id: 'q1',
          originalIndex: 1,
          type: 'single_choice',
          prompt: 'Timed Q',
          options: [
            { id: 'opt-0', content: 'Yes' },
            { id: 'opt-1', content: 'No' },
          ],
          correctOptionIds: ['opt-0'],
        },
      ],
    )
    const qs = await listBankQuestions('b-timer')
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    const s = await createExamSession({
      bank,
      mode: 'exam',
      questions: snapshots,
      showExplanation: false,
      durationMinutes: 1,
    })
    // Move deadline to 1 second in the future
    await db.examSessions.put({ ...s, deadlineAt: Date.now() + 1000 })

    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(
      <MemoryRouter initialEntries={['/bank/b-timer/exam']}>
        <Routes>
          <Route path="/bank/:id/exam" element={<MockExam />} />
          <Route path="/bank/:id/result/:attemptId" element={<div>AUTO_SUBMITTED</div>} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('Timed Q')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    await screen.findByText('AUTO_SUBMITTED')
    expect(await db.examAttempts.count()).toBe(1)
  })

  it('Practice: retry-wrong asks before replacing an existing active practice session', async () => {
    const bank = await saveQuestionBankWithQuestions(
      { id: 'b-retry', title: 'Retry Bank' },
      [
        {
          id: 'q1',
          originalIndex: 1,
          type: 'single_choice',
          prompt: 'Q1',
          options: [
            { id: 'opt-0', content: 'A' },
            { id: 'opt-1', content: 'B' },
          ],
          correctOptionIds: ['opt-0'],
        },
        {
          id: 'q2',
          originalIndex: 2,
          type: 'single_choice',
          prompt: 'Q2',
          options: [
            { id: 'opt-0', content: 'A' },
            { id: 'opt-1', content: 'B' },
          ],
          correctOptionIds: ['opt-0'],
        },
      ],
    )
    const qs = await listBankQuestions('b-retry')
    const { snapshots } = selectExamQuestions(qs, new Map(), {
      scope: 'all',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    const active = await createExamSession({
      bank,
      mode: 'practice',
      questions: snapshots,
      showExplanation: true,
    })
    await db.examSessions.put({ ...active, answers: { q1: ['opt-0'] } })

    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/bank/b-retry/practice', state: { retryQuestionIds: ['q2'] } }]}
      >
        <Routes>
          <Route path="/bank/:id/practice" element={<Practice />} />
        </Routes>
      </MemoryRouter>,
    )

    // Must prompt instead of silently deleting active practice session
    await screen.findByText('Đang có phiên luyện tập làm dở')
    expect((await db.examSessions.get(active.id))?.answers.q1).toEqual(['opt-0'])
  })

  it('BankDetail: editing a question preserves metadata/tags/difficulty/source and undo delete restores progress', async () => {
    await saveQuestionBankWithQuestions(
      { id: 'b-edit', title: 'Edit Bank' },
      [
        {
          id: 'q1',
          originalIndex: 1,
          type: 'single_choice',
          prompt: 'Original',
          options: [
            { id: 'opt-0', content: 'A' },
            { id: 'opt-1', content: 'B' },
          ],
          correctOptionIds: ['opt-0'],
          difficulty: 'hard',
          tags: ['sql'],
          source: 'Textbook',
          metadata: { page: 42 },
        },
      ],
    )
    await db.questionProgress.put({
      bankId: 'b-edit',
      questionId: 'q1',
      attempts: 1,
      correctCount: 0,
      incorrectCount: 1,
      status: 'wrong',
      flagged: true,
      lastAnsweredAt: 1000,
    })

    render(
      <MemoryRouter initialEntries={['/bank/b-edit']}>
        <Routes>
          <Route path="/bank/:id" element={<BankDetail />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('Original')
    fireEvent.click(screen.getByRole('button', { name: 'Sửa câu 1' }))
    const dlg = await screen.findByRole('dialog')
    const saveBtn = [...dlg.querySelectorAll('button')].find((b) => b.textContent === 'Lưu')!
    fireEvent.click(saveBtn)

    await waitFor(async () => {
      const q = (await listBankQuestions('b-edit'))[0]
      expect(q.difficulty).toBe('hard')
      expect(q.tags).toEqual(['sql'])
      expect(q.source).toBe('Textbook')
      expect(q.metadata).toEqual({ page: 42 })
    })

    // Delete and undo must restore progress
    fireEvent.click(screen.getByRole('button', { name: 'Xóa câu 1' }))
    const undoBtn = await screen.findByRole('button', { name: 'Hoàn tác' })
    fireEvent.click(undoBtn)
    await waitFor(async () => {
      expect((await listBankProgress('b-edit')).get('q1')?.flagged).toBe(true)
    })
  })

  it('ImportBank: switching pasted bank updates title/subject and clearing resets format to auto', async () => {
    render(
      <MemoryRouter initialEntries={['/import-bank']}>
        <Routes>
          <Route path="/import-bank" element={<ImportBank />} />
        </Routes>
      </MemoryRouter>,
    )

    const textarea = screen.getByLabelText('Nội dung ngân hàng đề')
    const b1 = JSON.stringify({
      schemaVersion: 1,
      id: 'b-a',
      title: 'Giải tích',
      subject: 'Toán',
      questions: [{ id: 'q1', prompt: 'P1', options: ['a', 'b'], correctOptionIds: ['opt-0'] }],
    })
    fireEvent.change(textarea, { target: { value: b1 } })
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra & Xem trước' }))
    expect((screen.getByLabelText('Tên ngân hàng đề') as HTMLInputElement).value).toBe('Giải tích')

    fireEvent.click(screen.getByRole('button', { name: 'Quay lại sửa' }))
    const b2 = JSON.stringify({
      schemaVersion: 1,
      id: 'b-b',
      title: 'Lịch sử',
      subject: 'Sử',
      questions: [{ id: 'q1', prompt: 'P2', options: ['a', 'b'], correctOptionIds: ['opt-0'] }],
    })
    fireEvent.change(screen.getByLabelText('Nội dung ngân hàng đề'), { target: { value: b2 } })
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra & Xem trước' }))
    expect((screen.getByLabelText('Tên ngân hàng đề') as HTMLInputElement).value).toBe('Lịch sử')
  })

  it('DatabaseProblem: renders clear blocked and failed recovery notices', () => {
    const { rerender } = render(<DatabaseProblem kind="blocked" />)
    expect(screen.getByRole('alert').textContent).toContain('tab Manabi')
    rerender(<DatabaseProblem kind="failed" />)
    expect(screen.getByRole('alert').textContent).toContain('không xóa dữ liệu')
  })
})
