import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { db } from '../../lib/db'
import { wipeLibrary } from '../../lib/backup'
import type { ExamSession, Question } from '../../lib/questionSchema'
import { listBankQuestions, saveQuestionBankWithQuestions } from '../../store/questionBanks'
import * as sessions from '../../store/examSessions'
import { selectExamQuestions } from '../../lib/examEngine'
import { useSessionSaver } from '../../hooks/useSessionSaver'
import BankDetail from '../BankDetail'
import ImportBank from '../ImportBank'
import MockExam from './MockExam'
import Practice from './Practice'

const question = (n: number, over: Partial<Question> = {}): Omit<Question, 'bankId'> => ({
  id: `q${n}`,
  originalIndex: n,
  type: 'single_choice',
  prompt: `Đề số ${n}`,
  options: ['một', 'hai', 'ba'].map((content, i) => ({ id: `opt-${i}`, content: `${content} ${n}` })),
  correctOptionIds: ['opt-1'],
  ...over,
})

const seedBank = (count: number, over: Partial<Question>[] = []) =>
  saveQuestionBankWithQuestions(
    { id: 'b', title: 'Ngân hàng thử' },
    Array.from({ length: count }, (_, i) => question(i + 1, over[i])),
  )

const seedSession = async (mode: 'exam' | 'practice', durationMinutes: number | null = null) => {
  const bank = (await db.questionBanks.get('b'))!
  const { snapshots } = selectExamQuestions(await listBankQuestions('b'), new Map(), {
    scope: 'all',
    shuffleQuestions: false,
    shuffleOptions: false,
  })
  return sessions.createExamSession({
    bank,
    mode,
    questions: snapshots,
    showExplanation: true,
    durationMinutes,
  })
}

const open = (path: string, state?: unknown) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path="/bank/:id" element={<BankDetail />} />
        <Route path="/bank/:id/practice" element={<Practice />} />
        <Route path="/bank/:id/exam" element={<MockExam />} />
        <Route path="/bank/:id/result/:attemptId" element={<p>TRANG KẾT QUẢ</p>} />
        <Route path="/banks/import" element={<ImportBank />} />
      </Routes>
    </MemoryRouter>,
  )

const button = (name: string | RegExp) => screen.getByRole('button', { name })

beforeEach(async () => {
  await wipeLibrary()
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('Luyện tập', () => {
  it('không nhận phím tắt khi hộp thoại đang mở', async () => {
    await seedBank(2)
    const s = await seedSession('practice')
    open('/bank/b/practice')
    await screen.findByText('Đề số 1')
    fireEvent.click(button('Làm phiên mới'))
    await screen.findByRole('dialog')
    for (const key of ['2', 'Enter', 'ArrowRight', 'f']) fireEvent.keyDown(document.body, { key })
    await act(() => new Promise((r) => setTimeout(r, 60)))
    expect(await db.examSessions.get(s.id)).toMatchObject({
      answers: {},
      checkedIds: [],
      currentIndex: 0,
      flaggedIds: [],
    })
  })

  it('từ "Làm lại câu sai", "Làm phiên mới" mở được phiên toàn bộ ngân hàng', async () => {
    await seedBank(3)
    open('/bank/b/practice', { retryQuestionIds: ['q2'] })
    await screen.findByText('Đề số 2')
    fireEvent.click(button('Làm phiên mới'))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Bỏ phiên hiện tại' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu luyện tập' }))
    expect(await screen.findByText('Đề số 1')).toBeInTheDocument()
    expect(screen.queryByText(/Không có câu hỏi hợp lệ/)).toBeNull()
  })

  it('báo lỗi khi nộp không thành công, và nộp lại được', async () => {
    await seedBank(1)
    await seedSession('practice')
    open('/bank/b/practice')
    await screen.findByText('Đề số 1')
    const submit = vi.spyOn(db.examAttempts, 'put').mockRejectedValueOnce(new Error('đĩa đầy'))
    fireEvent.click(button('Nộp bài'))
    expect(await screen.findByRole('alert')).toHaveTextContent(/nộp/i)
    submit.mockRestore()
    fireEvent.click(button('Nộp bài'))
    await screen.findByText('TRANG KẾT QUẢ')
    expect(await db.examAttempts.count()).toBe(1)
  })
})

describe('Tự lưu', () => {
  it('vẫn lưu thao tác cuối khi rời màn hình trong lúc lần lưu trước chưa xong', async () => {
    await seedBank(2)
    const s = await seedSession('practice')
    const { result, unmount } = renderHook(() => useSessionSaver())
    act(() => result.current.resetSession(s))
    act(() => result.current.persist({ ...s, answers: { q1: ['opt-0'] } }))
    act(() => {
      const cur = result.current.latestRef.current as ExamSession
      result.current.persist({ ...cur, answers: { ...cur.answers, q2: ['opt-1'] } })
    })
    unmount()
    await waitFor(async () =>
      expect((await db.examSessions.get(s.id))?.answers).toEqual({ q1: ['opt-0'], q2: ['opt-1'] }),
    )
  })
})

describe('Thi thử', () => {
  it('vẫn tự nộp khi hết giờ dù lần nộp tay ngay trước đó gặp xung đột', async () => {
    await seedBank(2)
    const s = await seedSession('exam', 5)
    const deadlineAt = Date.now() + 900
    await db.examSessions.put({ ...s, deadlineAt })
    open('/bank/b/exam')
    await screen.findByText('Đề số 1')
    // The submit by hand starts in time, but its conflict comes back only after time is up.
    const submit = vi.spyOn(sessions, 'submitExamSession').mockImplementationOnce(async () => {
      await new Promise((r) => setTimeout(r, deadlineAt + 300 - Date.now()))
      throw new sessions.SessionConflictError((await db.examSessions.get(s.id))!)
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Nộp bài' })[0])
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Nộp bài' }))
    await screen.findByText('TRANG KẾT QUẢ', {}, { timeout: 4000 })
    expect(submit).toHaveBeenCalledTimes(2)
    expect(await db.examAttempts.count()).toBe(1)
  })

  it('nộp tay lỗi thì không nói là hết giờ', async () => {
    await seedBank(1)
    await seedSession('exam', 5)
    open('/bank/b/exam')
    await screen.findByText('Đề số 1')
    vi.spyOn(db.examAttempts, 'put').mockRejectedValueOnce(new Error('đĩa đầy'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Nộp bài' })[0])
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Nộp bài' }))
    expect(await screen.findByRole('alert')).not.toHaveTextContent(/hết giờ/i)
    fireEvent.click(button('Thử nộp lại'))
    await screen.findByText('TRANG KẾT QUẢ')
  })

  it('gõ lại khoảng câu bằng bàn phím cho đúng số đã gõ', async () => {
    const user = userEvent.setup()
    await seedBank(60)
    open('/bank/b/exam')
    await user.selectOptions(await screen.findByLabelText('Phạm vi câu hỏi'), 'range')
    for (const [name, value] of [['Từ câu', '20'], ['Đến câu', '25']]) {
      const field = screen.getByLabelText(name)
      await user.click(field)
      await user.keyboard('{End}{Backspace}{Backspace}{Backspace}' + value)
      expect(field).toHaveValue(Number(value))
    }
    await user.click(button('Bắt đầu thi thử'))
    expect(await screen.findByText('Câu 1 / 6')).toBeInTheDocument()
    expect(screen.getByText('Đề số 20')).toBeInTheDocument()
  })

  it('cho biết phương án nào đang được chọn mà không cần nhìn màu', async () => {
    await seedBank(1, [{ type: 'multiple_choice', correctOptionIds: ['opt-0', 'opt-2'] }])
    await seedSession('exam')
    open('/bank/b/exam')
    await screen.findByText('Đề số 1')
    fireEvent.click(button(/^A\./))
    expect(button(/^A\./)).toHaveAttribute('aria-pressed', 'true')
    expect(button(/^B\./)).toHaveAttribute('aria-pressed', 'false')
  })

  it('nói rõ có câu bị bỏ ra vì chưa có đáp án', async () => {
    await seedBank(3, [{}, { correctOptionIds: [] }])
    open('/bank/b/exam')
    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu thi thử' }))
    await screen.findByText('Câu 1 / 2')
    expect(screen.getByText(/chưa có đáp án/)).toBeInTheDocument()
  })
})

describe('Ngân hàng đề', () => {
  it('câu mới không tự có đáp án đúng, và không lưu khi đáp án trỏ vào ô trống', async () => {
    const user = userEvent.setup()
    await seedBank(1)
    open('/bank/b')
    await user.click(await screen.findByRole('button', { name: 'Thêm câu hỏi' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getAllByRole('radio').some((r) => (r as HTMLInputElement).checked)).toBe(false)
    await user.type(dialog.getByLabelText('Nội dung câu hỏi'), 'Mới')
    await user.type(dialog.getByLabelText('Phương án 1'), 'x')
    await user.type(dialog.getByLabelText('Phương án 2'), 'y')
    await user.click(dialog.getByRole('radio', { name: /phương án 3/ }))
    await user.click(dialog.getByRole('button', { name: /lưu/i }))
    expect(await dialog.findByRole('alert')).toBeInTheDocument()
    expect(await db.questions.count()).toBe(1)
  })

  it('mở được mọi lượt làm bài cũ, không chỉ năm lượt gần nhất', async () => {
    await seedBank(1)
    for (let i = 0; i < 7; i++) await sessions.submitExamSession((await seedSession('exam')).id)
    open('/bank/b')
    await screen.findByText('Lịch sử làm bài')
    fireEvent.click(await screen.findByRole('button', { name: /7 lượt/ }))
    expect(screen.getAllByRole('link', { name: /điểm/ })).toHaveLength(7)
  })

  it('chọn lại đúng tệp vừa sửa thì đọc nội dung mới', async () => {
    const user = userEvent.setup()
    open('/banks/import')
    const field = screen.getByLabelText('Chọn tệp ngân hàng đề') as HTMLInputElement
    await user.upload(field, new File(['prompt,option_a,option_b,correct\nMột?,x,y,A\n'], 'de.csv'))
    await screen.findByText(/Tổng 1 câu/)
    // A browser stays silent when the same path is chosen while the field still holds it.
    expect(field.value).toBe('')
  })
})
