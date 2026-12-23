import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { wipeLibrary } from '../../lib/backup'
import { saveQuestionBankWithQuestions } from '../../store/questionBanks'
import ImportBank from '../ImportBank'
import BankDetail from '../BankDetail'
import MockExam from './MockExam'

beforeEach(async () => {
  await wipeLibrary()
})

describe('R05, R06, R07: Vietnamese UI labels, sticky import bar & mobile question sheet', () => {
  it('R05 & R06: Import Preview shows Vietnamese question types (no raw enum) and sticky save bar', async () => {
    render(
      <MemoryRouter initialEntries={['/banks/import']}>
        <Routes>
          <Route path="/banks/import" element={<ImportBank />} />
        </Routes>
      </MemoryRouter>,
    )

    const payload = JSON.stringify({
      schemaVersion: 1,
      title: 'Test R05',
      questions: [
        { id: 'q1', type: 'single_choice', prompt: 'P1', options: ['A', 'B'], correctOptionIds: ['opt-0'] },
        { id: 'q2', type: 'multiple_choice', prompt: 'P2', options: ['A', 'B'], correctOptionIds: ['opt-0', 'opt-1'] },
        { id: 'q3', type: 'true_false', prompt: 'P3', options: ['Đúng', 'Sai'], correctOptionIds: ['opt-0'] },
      ],
    })
    fireEvent.change(screen.getByLabelText('Nội dung ngân hàng đề'), { target: { value: payload } })
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra & Xem trước' }))

    expect(screen.queryByText(/single_choice|multiple_choice|true_false/)).toBeNull()
    expect(screen.getByText(/Một đáp án/)).toBeInTheDocument()
    expect(screen.getByText(/Nhiều đáp án/)).toBeInTheDocument()
    expect(screen.getByText(/Đúng \/ Sai/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Lưu ngân hàng \(3 câu\)/ })).toBeInTheDocument()
  })

  it('R05: BankDetail shows Vietnamese question types without raw enums', async () => {
    await saveQuestionBankWithQuestions(
      { id: 'b-r05', title: 'Bank R05' },
      [
        {
          id: 'q1',
          originalIndex: 1,
          type: 'true_false',
          prompt: 'Đúng hay sai?',
          options: [
            { id: 'opt-0', content: 'Đúng' },
            { id: 'opt-1', content: 'Sai' },
          ],
          correctOptionIds: ['opt-0'],
        },
      ],
    )

    render(
      <MemoryRouter initialEntries={['/bank/b-r05']}>
        <Routes>
          <Route path="/bank/:id" element={<BankDetail />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('Đúng hay sai?')
    expect(screen.queryByText(/single_choice|multiple_choice|true_false/)).toBeNull()
    expect(screen.getByText('Đúng / Sai')).toBeInTheDocument()
  })

  it('R07: Mobile question sheet opens, jumps without losing answers, has no submit button, closes on Escape', async () => {
    await saveQuestionBankWithQuestions(
      { id: 'b-r07', title: 'Bank R07' },
      Array.from({ length: 10 }, (_, i) => ({
        id: `q${i + 1}`,
        originalIndex: i + 1,
        type: 'single_choice' as const,
        prompt: `Prompt #${i + 1}`,
        options: [
          { id: 'opt-0', content: 'Alpha' },
          { id: 'opt-1', content: 'Beta' },
        ],
        correctOptionIds: ['opt-0'],
      })),
    )

    render(
      <MemoryRouter initialEntries={['/bank/b-r07/exam']}>
        <Routes>
          <Route path="/bank/:id/exam" element={<MockExam />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('Thiết lập bài thi thử')
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu thi thử' }))
    await screen.findByText('Prompt #1')

    // Answer Q1, then open mobile question sheet
    fireEvent.click(screen.getByRole('button', { name: /A\./ }))
    fireEvent.click(screen.getByRole('button', { name: /Danh sách câu \(1\/10\)/ }))

    const dialog = await screen.findByRole('dialog')
    // Sheet must NOT contain a submit button (prevents accidental submit)
    expect([...dialog.querySelectorAll('button')].some((b) => b.textContent === 'Nộp bài')).toBe(false)

    // Jump to Q7
    fireEvent.click(screen.getByRole('button', { name: /Chuyển tới câu 7/ }))
    await screen.findByText('Prompt #7')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Re-open and close with Escape
    fireEvent.click(screen.getByRole('button', { name: /Danh sách câu \(1\/10\)/ }))
    await screen.findByRole('dialog')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
