import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { db, saveSettings } from '../lib/db'
import { dayOf } from '../lib/schedule'
import { emptyProgress } from '../lib/scheduler'
import { clearDb, makeTerms, seedSet } from '../test/helpers'

beforeEach(async () => {
  await clearDb()
})

const openReview = () =>
  render(
    <MemoryRouter initialEntries={['/review']}>
      <App />
    </MemoryRouter>,
  )

const makeDue = (setId: string, termId: string) => {
  const now = Date.now()
  const today = dayOf(now)
  return db.progress.put({
    ...emptyProgress(setId, termId),
    seen: 1,
    lastSeen: now,
    review: { step: 0, due: today, last: today - 1 },
  })
}

describe('Review', () => {
  it('mixes cards from two sets, advances review.step to 1 on right answers, and ends on the done screen', async () => {
    const user = userEvent.setup()
    await seedSet({
      id: 'set-a',
      title: 'Sinh học',
      terms: makeTerms([
        ['mitochondria', 'powerhouse'],
        ['ribosome', 'proteins'],
      ]),
    })
    await seedSet({
      id: 'set-b',
      title: 'Hóa học',
      terms: makeTerms([['oxygen', 'oxy']]),
    })
    await makeDue('set-a', 't1')
    await makeDue('set-b', 't1')

    const answers = new Map([
      ['mitochondria', 'powerhouse'],
      ['oxygen', 'oxy'],
    ])
    const seen = new Set<string>()

    openReview()
    expect(await screen.findByText('Câu 1/2')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Điều hướng chính' })).not.toBeInTheDocument()

    for (let i = 1; i <= 2; i++) {
      await screen.findByText(`Câu ${i}/2`)
      const prompt = screen.getByTestId('prompt').textContent ?? ''
      seen.add(prompt)
      await user.type(
        screen.getByRole('textbox', { name: 'Câu trả lời của bạn' }),
        answers.get(prompt)!,
      )
      await user.click(screen.getByRole('button', { name: 'Trả lời' }))
      await user.click(await screen.findByRole('button', { name: /Tiếp tục/ }))
    }

    expect(seen).toEqual(new Set(['mitochondria', 'oxygen']))
    expect(await screen.findByRole('heading', { name: 'Xong buổi ôn' })).toBeInTheDocument()
    expect(screen.getByText(/Bạn nhớ cả 2 thẻ\./)).toBeInTheDocument()

    await waitFor(async () => {
      expect((await db.progress.get(['set-a', 't1']))?.review?.step).toBe(1)
      expect((await db.progress.get(['set-b', 't1']))?.review?.step).toBe(1)
    })
  })

  it('repeats a missed card at the end marked Hỏi lại, keeps step 0, and reports 1 missed card', async () => {
    const user = userEvent.setup()
    await seedSet({
      id: 'set-1',
      title: 'Từ vựng',
      terms: makeTerms([
        ['alpha', 'one'],
        ['beta', 'two'],
      ]),
    })
    await makeDue('set-1', 't1')
    await makeDue('set-1', 't2')

    const answers = new Map([
      ['alpha', 'one'],
      ['beta', 'two'],
    ])
    const termIdOf = new Map([
      ['alpha', 't1'],
      ['beta', 't2'],
    ])

    openReview()
    await screen.findByText('Câu 1/2')
    const missedPrompt = screen.getByTestId('prompt').textContent ?? ''

    await user.type(screen.getByRole('textbox', { name: 'Câu trả lời của bạn' }), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Trả lời' }))
    await user.click(await screen.findByRole('button', { name: /Tiếp tục/ }))

    await screen.findByText('Câu 2/3')
    const secondPrompt = screen.getByTestId('prompt').textContent ?? ''
    expect(secondPrompt).not.toBe(missedPrompt)
    await user.type(
      screen.getByRole('textbox', { name: 'Câu trả lời của bạn' }),
      answers.get(secondPrompt)!,
    )
    await user.click(screen.getByRole('button', { name: 'Trả lời' }))
    await user.click(await screen.findByRole('button', { name: /Tiếp tục/ }))

    await screen.findByText('Câu 3/3')
    expect(screen.getByText('Hỏi lại')).toBeInTheDocument()
    expect(screen.getByTestId('prompt')).toHaveTextContent(missedPrompt)

    await user.type(
      screen.getByRole('textbox', { name: 'Câu trả lời của bạn' }),
      answers.get(missedPrompt)!,
    )
    await user.click(screen.getByRole('button', { name: 'Trả lời' }))
    await user.click(await screen.findByRole('button', { name: /Tiếp tục/ }))

    expect(await screen.findByRole('heading', { name: 'Xong buổi ôn' })).toBeInTheDocument()
    expect(
      screen.getByText(/Đã ôn 2 thẻ, 1 thẻ quên sẽ quay lại vào ngày mai\./),
    ).toBeInTheDocument()

    await waitFor(async () => {
      expect((await db.progress.get(['set-1', termIdOf.get(missedPrompt)!]))?.review?.step).toBe(0)
      expect((await db.progress.get(['set-1', termIdOf.get(secondPrompt)!]))?.review?.step).toBe(1)
    })
  })

  it('removes the miss when overridden with Tôi trả lời đúng: no repeat and step 1', async () => {
    const user = userEvent.setup()
    await seedSet({
      id: 'set-1',
      title: 'Từ vựng',
      terms: makeTerms([['alpha', 'one']]),
    })
    await makeDue('set-1', 't1')

    openReview()
    await screen.findByText('Câu 1/1')

    await user.type(screen.getByRole('textbox', { name: 'Câu trả lời của bạn' }), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Trả lời' }))
    await user.click(await screen.findByRole('button', { name: 'Tôi trả lời đúng' }))
    await user.click(screen.getByRole('button', { name: /Tiếp tục/ }))

    expect(await screen.findByRole('heading', { name: 'Xong buổi ôn' })).toBeInTheDocument()
    expect(screen.getByText(/Bạn nhớ cả 1 thẻ\./)).toBeInTheDocument()
    expect(screen.queryByText('Hỏi lại')).not.toBeInTheDocument()

    await waitFor(async () => {
      expect((await db.progress.get(['set-1', 't1']))?.review?.step).toBe(1)
    })
  })

  it('in flip mode hides verdict buttons until flipped and saves on Đã nhớ', async () => {
    const user = userEvent.setup()
    await seedSet({
      id: 'set-1',
      title: 'Từ vựng',
      terms: makeTerms([['alpha', 'one']]),
    })
    await makeDue('set-1', 't1')
    await saveSettings({ reviewBy: 'flip' })

    openReview()
    const showAnswer = await screen.findByRole('button', { name: 'Xem đáp án' })
    expect(screen.queryByRole('button', { name: 'Đã nhớ' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Chưa nhớ' })).not.toBeInTheDocument()

    await user.click(showAnswer)
    const knownButton = await screen.findByRole('button', { name: 'Đã nhớ' })
    expect(screen.getByRole('button', { name: 'Chưa nhớ' })).toBeInTheDocument()

    await user.click(knownButton)
    expect(await screen.findByRole('heading', { name: 'Xong buổi ôn' })).toBeInTheDocument()

    await waitFor(async () => {
      const row = await db.progress.get(['set-1', 't1'])
      expect(row?.known).toBe(true)
      expect(row?.review?.step).toBe(1)
    })
  })

  it(
    'offers Ôn tiếp 2 thẻ when 12 cards are due with reviewSize 10 and starts the next session',
    async () => {
      const user = userEvent.setup()
      const pairs: Array<[string, string]> = Array.from({ length: 12 }, (_, i) => [
        `q${i + 1}`,
        `a${i + 1}`,
      ])
      await seedSet({ id: 'set-1', title: 'Mười hai thẻ', terms: makeTerms(pairs) })
      await Promise.all(pairs.map((_, i) => makeDue('set-1', `t${i + 1}`)))
      await saveSettings({ reviewSize: 10 })

      const answers = new Map(pairs)
      openReview()

      for (let i = 1; i <= 10; i++) {
        await screen.findByText(`Câu ${i}/10`)
        const prompt = screen.getByTestId('prompt').textContent ?? ''
        await user.type(
          screen.getByRole('textbox', { name: 'Câu trả lời của bạn' }),
          `${answers.get(prompt)!}{Enter}`,
        )
        await user.click(await screen.findByRole('button', { name: /Tiếp tục/ }))
      }

      expect(await screen.findByRole('heading', { name: 'Xong buổi ôn' })).toBeInTheDocument()
      expect(screen.getByText(/Còn 2 thẻ đến hạn\./)).toBeInTheDocument()
      const moreButton = screen.getByRole('button', { name: 'Ôn tiếp 2 thẻ' })
      await user.click(moreButton)

      for (let i = 1; i <= 2; i++) {
        await screen.findByText(`Câu ${i}/2`)
        const prompt = screen.getByTestId('prompt').textContent ?? ''
        await user.type(
          screen.getByRole('textbox', { name: 'Câu trả lời của bạn' }),
          `${answers.get(prompt)!}{Enter}`,
        )
        await user.click(await screen.findByRole('button', { name: /Tiếp tục/ }))
      }

      expect(await screen.findByRole('heading', { name: 'Xong buổi ôn' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Ôn tiếp/ })).not.toBeInTheDocument()
    },
    15_000,
  )

  it('shows the empty message when nothing is due today', async () => {
    await seedSet()
    openReview()

    expect(
      await screen.findByRole('heading', { name: 'Hôm nay không có thẻ nào cần ôn' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Thẻ đã học sẽ tự quay lại đây vào ngày nên ôn.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Về trang chủ' })).toBeInTheDocument()
  })

  it('keeps a miss when the way of asking is changed before moving on', async () => {
    const user = userEvent.setup()
    await seedSet({ id: 'set-1', title: 'Từ vựng', terms: makeTerms([['alpha', 'one']]) })
    await makeDue('set-1', 't1')
    openReview()
    await user.type(await screen.findByRole('textbox', { name: 'Câu trả lời của bạn' }), 'wrong{Enter}')
    await user.click(screen.getByRole('button', { name: 'Tùy chọn' }))
    await user.click(await screen.findByRole('button', { name: 'Lật thẻ' }))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /Tiếp tục/ }))
    expect(await screen.findByText('Hỏi lại')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Xem đáp án' }))
    await user.click(await screen.findByRole('button', { name: 'Đã nhớ' }))
    expect(await screen.findByText(/1 thẻ quên sẽ quay lại vào ngày mai/)).toBeInTheDocument()
    expect((await db.progress.get(['set-1', 't1']))?.review?.step).toBe(0)
  })

  it('still saves the next answers after one could not be saved', async () => {
    const user = userEvent.setup()
    await seedSet({ id: 'set-1', title: 'Từ vựng', terms: makeTerms([['alpha', 'one'], ['beta', 'two']]) })
    await makeDue('set-1', 't1')
    await makeDue('set-1', 't2')
    const full = vi.spyOn(db.progress, 'put').mockRejectedValueOnce(new Error('disk full'))
    // The failed write is reported as an unhandled rejection, which would fail the run.
    const { process: node } = globalThis as unknown as {
      process: Record<'on' | 'off', (name: string, listener: () => void) => void>
    }
    const ignore = () => undefined
    node.on('unhandledRejection', ignore)
    try {
      openReview()
      const answers: Record<string, string> = { alpha: 'one', beta: 'two' }
      for (let i = 1; i <= 2; i++) {
        await screen.findByText(`Câu ${i}/2`)
        const prompt = screen.getByTestId('prompt').textContent ?? ''
        await user.type(screen.getByRole('textbox', { name: 'Câu trả lời của bạn' }), `${answers[prompt]}{Enter}`)
        await user.click(await screen.findByRole('button', { name: /Tiếp tục/ }))
      }
      expect(await screen.findByText(/Còn 1 thẻ đến hạn/)).toBeInTheDocument()
    } finally {
      node.off('unhandledRejection', ignore)
      full.mockRestore()
    }
  })
})
