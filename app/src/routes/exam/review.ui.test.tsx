import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { db } from '../../lib/db'
import { wipeLibrary } from '../../lib/backup'
import type { QuestionProgress } from '../../lib/questionSchema'
import { saveQuestionBankWithQuestions } from '../../store/questionBanks'
import BankDetail from '../BankDetail'
import Stats from '../Stats'
import MockExam from './MockExam'
import Practice from './Practice'

const chapters = ['Chương 1', 'Chương 1', 'Chương 1', 'Chương 2', 'Chương 2', undefined]

const answered = (n: number, correctCount: number, incorrectCount: number, correctStreak: number): QuestionProgress => ({
  bankId: 'b',
  questionId: `q${n}`,
  attempts: correctCount + incorrectCount,
  correctCount,
  incorrectCount,
  correctStreak,
  status: correctStreak > 0 ? 'correct' : 'wrong',
  flagged: false,
  lastAnsweredAt: 1,
})

beforeEach(async () => {
  await wipeLibrary()
  await saveQuestionBankWithQuestions(
    { id: 'b', title: 'Đề CSDL', subject: 'Cơ sở dữ liệu' },
    chapters.map((chapter, i) => ({
      id: `q${i + 1}`,
      originalIndex: i + 1,
      type: 'single_choice' as const,
      prompt: `Đề số ${i + 1}`,
      options: [
        { id: 'a', content: 'đúng' },
        { id: 'b', content: 'sai' },
      ],
      correctOptionIds: ['a'],
      ...(chapter ? { chapter } : {}),
    })),
  )
})

const seedProgress = () =>
  db.questionProgress.bulkPut([
    answered(1, 4, 0, 4), // right all along
    answered(2, 3, 1, 1), // one more right answer to go
    answered(4, 1, 2, 0), // wrong
    answered(5, 0, 3, 0), // wrong
  ])

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/bank/:id" element={<BankDetail />} />
        <Route path="/bank/:id/practice" element={<Practice />} />
        <Route path="/bank/:id/exam" element={<MockExam />} />
        <Route path="/stats" element={<Stats />} />
      </Routes>
    </MemoryRouter>,
  )

describe('trang ngân hàng đề', () => {
  it('ôn đúng các câu cần ôn chỉ với một lần bấm', async () => {
    await seedProgress()
    open('/bank/b')
    fireEvent.click(await screen.findByRole('button', { name: 'Ôn 3 câu sai' }))
    await screen.findByText('Câu 1 / 3')
    const [session] = await db.examSessions.toArray()
    expect(session.questions.map((q) => q.questionId)).toEqual(['q2', 'q4', 'q5'])
  })

  it('xếp chương yếu nhất trước và luyện được từng chương', async () => {
    await seedProgress()
    open('/bank/b')
    const list = await screen.findByRole('region', { name: 'Theo chương' })
    const rows = within(list).getAllByRole('listitem').map((li) => li.textContent)
    expect(rows).toHaveLength(3)
    // 1 of 6, then 7 of 8, then a chapter nobody has touched.
    expect(rows[0]).toMatch(/^Chương 2Đã làm 2\/2 câu · Trả lời đúng 16,7% · 2 câu cần ôn/)
    expect(rows[1]).toMatch(/^Chương 1Đã làm 2\/3 câu · Trả lời đúng 87,5% · 1 câu cần ôn/)
    expect(rows[2]).toMatch(/^Chưa phân chươngĐã làm 0\/1 câu/)
    expect(within(list).queryByRole('button', { name: 'Ôn 0 câu sai: Chưa phân chương' })).toBeNull()

    fireEvent.click(within(list).getByRole('button', { name: 'Luyện chương: Chương 1' }))
    await screen.findByText('Câu 1 / 3')
    expect((await db.examSessions.toArray())[0].questions.map((q) => q.questionId)).toEqual(['q1', 'q2', 'q3'])
  })

  it('chưa làm câu nào thì không hiện thống kê trống', async () => {
    open('/bank/b')
    await screen.findByRole('heading', { name: 'Đề CSDL' })
    await screen.findByText('Đề số 1')
    expect(screen.queryByRole('region', { name: 'Theo chương' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Ôn/ })).toBeNull()
  })

  it('đang có phiên dở thì hỏi trước, nói rõ số câu sẽ làm', async () => {
    await seedProgress()
    const first = open('/bank/b')
    fireEvent.click(await screen.findByRole('button', { name: 'Luyện chương: Chương 1' }))
    await screen.findByText('Câu 1 / 3')
    first.unmount()

    open('/bank/b')
    fireEvent.click(await screen.findByRole('button', { name: 'Ôn 2 câu sai: Chương 2' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('bỏ phiên đó để làm 2 câu vừa chọn')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bỏ phiên cũ, làm 2 câu này' }))
    await screen.findByText('Câu 1 / 2')
    expect(screen.getByText('Đề số 4')).toBeInTheDocument()
  })
})

describe('chọn câu hỏi', () => {
  it.each([
    ['practice', 'Bắt đầu luyện tập'],
    ['exam', 'Bắt đầu thi thử'],
  ])('%s: ghép chương với trạng thái và báo số câu khớp trước khi bắt đầu', async (mode, start) => {
    const user = userEvent.setup()
    await seedProgress()
    open(`/bank/b/${mode}`)
    expect(await screen.findByText('Có 6 câu phù hợp')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Phạm vi câu hỏi'), 'Theo chương')
    expect(screen.queryByText(/câu phù hợp|Không có câu nào/)).toBeNull()
    await user.click(screen.getByRole('button', { name: start }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Hãy chọn một chương')

    await user.selectOptions(screen.getByLabelText('Chọn chương'), 'Chưa phân chương')
    await user.selectOptions(screen.getByLabelText('Trạng thái câu hỏi'), 'Câu sai cần ôn')
    expect(screen.getByText('Không có câu nào phù hợp')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Chọn chương'), 'Chương 2')
    expect(screen.getByText('Có 2 câu phù hợp')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: start }))
    await screen.findByText('Câu 1 / 2')
    expect(screen.getByText('Đề số 4')).toBeInTheDocument()
  })
})

describe('trang Thống kê', () => {
  it('có số liệu dù chỉ dùng ngân hàng đề, không có bộ thẻ', async () => {
    await seedProgress()
    open('/stats')
    const section = await screen.findByRole('region', { name: 'Ngân hàng đề theo môn' })
    expect(within(section).getByRole('heading', { name: 'Cơ sở dữ liệu' })).toBeInTheDocument()
    // 8 right out of 14.
    expect(within(section).getAllByText(/Đã làm 4\/6 câu · Trả lời đúng 57,1%/)).toHaveLength(2)
    expect(within(section).getByRole('link', { name: /Đề CSDL/ })).toHaveAttribute('href', '/bank/b')
    expect(screen.queryByText(/Chưa có dữ liệu học/)).toBeNull()
    expect(screen.queryByText('Theo bộ thẻ')).toBeNull()
  })

  it('ít câu trả lời thì nói chưa đủ dữ liệu, không đưa ra tỷ lệ', async () => {
    await db.questionProgress.put(answered(1, 0, 4, 0))
    open('/stats')
    const section = await screen.findByRole('region', { name: 'Ngân hàng đề theo môn' })
    expect(within(section).getAllByText(/chưa đủ dữ liệu/)).toHaveLength(2)
    expect(section.textContent).not.toContain('%')
  })
})
