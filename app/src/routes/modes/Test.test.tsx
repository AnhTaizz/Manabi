import { beforeEach, describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Test from './Test'
import { DEFINITION_OF, SAMPLE_PAIRS, TERM_OF, clearDb, renderAtSetRoute, seedSet } from '../../test/helpers'
import { loadModeStats } from '../../store/progress'
import { db } from '../../lib/db'
import { readTest } from '../../lib/testSession'

beforeEach(async () => {
  await clearDb()
  await seedSet()
})

const render = () => renderAtSetRoute(<Test />, 'test')

/** Turn off every question type except the named one. */
async function onlyType(user: ReturnType<typeof userEvent.setup>, keep: string) {
  for (const label of ['Tự viết', 'Trắc nghiệm', 'Đúng hoặc sai', 'Nối cặp']) {
    const toggle = screen.getByRole('switch', { name: label })
    const on = toggle.getAttribute('aria-checked') === 'true'
    if (on !== (label === keep)) await user.click(toggle)
  }
}

async function setCount(user: ReturnType<typeof userEvent.setup>, count: number) {
  const field = screen.getByLabelText('Số câu hỏi')
  await user.clear(field)
  await user.type(field, String(count))
}

/** Handing in with blanks asks first. */
async function confirmBlanks(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await screen.findByRole('dialog', { name: /còn câu chưa trả lời/i })
  await user.click(within(dialog).getByRole('button', { name: /nộp bài/i }))
}

describe('Test', () => {
  it('opens on a configuration screen, not a test', async () => {
    render()
    expect(await screen.findByText(/thiết lập bài kiểm tra/i)).toBeInTheDocument()
    expect(screen.getByText(/tối đa 6 câu/i)).toBeInTheDocument()
  })

  it('refuses to start with no question types selected', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)

    for (const label of ['Tự viết', 'Trắc nghiệm', 'Đúng hoặc sai']) {
      await user.click(screen.getByRole('switch', { name: label }))
    }
    expect(screen.getByText(/chọn ít nhất một dạng câu hỏi/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /bắt đầu làm bài/i })).toBeDisabled()
  })

  it('generates the requested number of questions', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Tự viết')
    await setCount(user, 3)
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))

    expect(await screen.findByText('Câu 1')).toBeInTheDocument()
    expect(screen.getByText('Câu 3')).toBeInTheDocument()
    expect(screen.queryByText('Câu 4')).not.toBeInTheDocument()
    expect(screen.getByText(/đã trả lời 0\/3 câu/i)).toBeInTheDocument()
  })

  it('grades a fully correct written test at 100% and records the score', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Tự viết')
    await setCount(user, 3)
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))

    const cards = await screen.findAllByRole('group')
    for (const [i, card] of cards.entries()) {
      const prompt = within(card).getByText(/^[a-z]+$/i).textContent ?? ''
      await user.type(
        within(card).getByLabelText(`Câu trả lời cho câu ${i + 1}`),
        DEFINITION_OF.get(prompt)!,
      )
    }

    await user.click(screen.getByRole('button', { name: /nộp bài/i }))
    expect(await screen.findByText('100%')).toBeInTheDocument()
    expect(await loadModeStats('set-1')).toBeTruthy()
    expect((await loadModeStats('set-1')).get('test')?.bestScore).toBe(100)
  })

  it('marks wrong answers and shows the expected answer in the review', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Tự viết')
    await setCount(user, 2)
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))

    await user.type(await screen.findByLabelText('Câu trả lời cho câu 1'), 'definitely wrong')
    await user.type(screen.getByLabelText('Câu trả lời cho câu 2'), 'also wrong')
    await user.click(screen.getByRole('button', { name: /nộp bài/i }))

    expect(await screen.findByText('0%')).toBeInTheDocument()
    expect(screen.getAllByText(/^đáp án:$/i).length).toBeGreaterThan(0)
  })

  it('counts an unanswered question as wrong rather than skipping it', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Tự viết')
    await setCount(user, 2)
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))
    await screen.findByText('Câu 1')

    await user.click(screen.getByRole('button', { name: /nộp bài/i }))
    await confirmBlanks(user)
    expect(await screen.findByText('0%')).toBeInTheDocument()
    expect(screen.getAllByText('bỏ trống').length).toBe(2)
  })

  it('offers a fresh test from the results screen', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Tự viết')
    await setCount(user, 1)
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))
    await screen.findByText('Câu 1')
    await user.click(screen.getByRole('button', { name: /nộp bài/i }))
    await confirmBlanks(user)

    await user.click(await screen.findByRole('button', { name: /làm bài mới/i }))
    expect(await screen.findByText(/thiết lập bài kiểm tra/i)).toBeInTheDocument()
  })

  it('moves to the next question on Enter and never hands in the test', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Tự viết')
    await setCount(user, 2)
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))

    await user.type(await screen.findByLabelText('Câu trả lời cho câu 1'), 'one{Enter}')
    expect(screen.getByLabelText('Câu trả lời cho câu 2')).toHaveFocus()
    await user.keyboard('two{Enter}')
    expect(screen.getByRole('button', { name: /nộp bài/i })).toHaveFocus()
    expect((await loadModeStats('set-1')).get('test')).toBeUndefined()
  })

  it('keeps the answers when leaving is called off', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Tự viết')
    await setCount(user, 2)
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))
    await user.type(await screen.findByLabelText('Câu trả lời cho câu 1'), 'one')

    await user.click(screen.getByRole('button', { name: 'Thoát' }))
    await user.click(await screen.findByRole('button', { name: /làm tiếp/i }))
    expect(screen.getByLabelText('Câu trả lời cho câu 1')).toHaveValue('one')
  })

  it('retries only the cards that were wrong or left blank', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Tự viết')
    await setCount(user, 3)
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))

    await screen.findByText('Câu 1')
    const prompts = SAMPLE_PAIRS.flat().filter((text) => screen.queryByText(text))
    expect(prompts).toHaveLength(3)
    const answer = DEFINITION_OF.get(prompts[0]) ?? TERM_OF.get(prompts[0])!
    const fields = screen.getAllByLabelText(/câu trả lời cho câu/i)
    for (const field of fields) await user.type(field, answer)
    await user.click(screen.getByRole('button', { name: /nộp bài/i }))

    await user.click(await screen.findByRole('button', { name: 'Làm lại 2 câu sai' }))
    expect(await screen.findByText(/đã trả lời 0\/2 câu/i)).toBeInTheDocument()
    expect(screen.queryByText(prompts.find((p) => (DEFINITION_OF.get(p) ?? TERM_OF.get(p)) === answer)!)).toBeNull()
    for (const field of screen.getAllByLabelText(/câu trả lời cho câu/i)) expect(field).toHaveValue('')
  })

  it('accepts either of two matching answers with the same words', async () => {
    const definitions = ['x', 'x', 'c', 'd', 'e']
    await seedSet({
      terms: definitions.map((definition, i) => ({ id: `t${i}`, term: `w${i}`, definition, starred: false })),
    })
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Nối cặp')
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))
    await screen.findByText('Câu 1')
    // The twins crossed over, the others straight.
    for (const [i, answer] of ['t1', 't0', 't2', 't3', 't4'].entries())
      await user.selectOptions(screen.getByRole('combobox', { name: new RegExp(`w${i}`) }), answer)
    await user.click(screen.getByRole('button', { name: /nộp bài/i }))
    expect(await screen.findByText('100%')).toBeInTheDocument()
  })

  it('has nothing to retry after a perfect test', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Tự viết')
    await setCount(user, 1)
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))
    const field = await screen.findByLabelText('Câu trả lời cho câu 1')
    const prompt = SAMPLE_PAIRS.flat().find((text) => screen.queryByText(text))!
    await user.type(field, DEFINITION_OF.get(prompt) ?? TERM_OF.get(prompt)!)
    await user.click(screen.getByRole('button', { name: /nộp bài/i }))
    expect(await screen.findByText('100%')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /làm lại/i })).toBeNull()
  })

  it('says so when a changed set makes the unfinished test unusable', async () => {
    const user = userEvent.setup()
    const page = render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    await onlyType(user, 'Tự viết')
    await setCount(user, 2)
    await user.click(screen.getByRole('button', { name: /bắt đầu làm bài/i }))
    await user.type(await screen.findByLabelText('Câu trả lời cho câu 1'), 'one')
    page.unmount()

    const set = (await db.sets.get('set-1'))!
    expect(readTest('set-1', set.terms)).not.toBeNull()
    await db.sets.put({ ...set, terms: set.terms.map((c, i) => (i ? c : { ...c, definition: 'changed' })) })

    const again = render()
    expect(await screen.findByText(/bộ thẻ đã thay đổi/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /bắt đầu làm bài/i })).toBeEnabled()
    again.unmount()

    render()
    await screen.findByText(/thiết lập bài kiểm tra/i)
    expect(screen.queryByText(/bộ thẻ đã thay đổi/i)).toBeNull()
  })
})
