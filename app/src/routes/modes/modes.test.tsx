import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from '../../App'
import { getSet, saveSet } from '../../store/sets'
import { recordAnswer, resetProgress, setKnown } from '../../store/progress'
import { clearDb, seedSet } from '../../test/helpers'

beforeEach(async () => {
  sessionStorage.clear()
  localStorage.clear()
  await clearDb()
})

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )

const card = (n: number) => ({ id: `t${n}`, term: `term ${n}`, definition: `def ${n}`, starred: false })

describe('a test in progress', () => {
  const startAndAnswer = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('switch', { name: /trắc nghiệm/i }))
    await user.click(screen.getByRole('switch', { name: /đúng hoặc sai/i }))
    await user.click(screen.getByRole('switch', { name: /nối cặp/i }))
    await user.click(screen.getByRole('button', { name: 'Bắt đầu làm bài' }))
    await user.type(await screen.findByLabelText('Câu trả lời cho câu 1'), 'câu trả lời')
  }

  it('is still there after leaving without being asked', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: [card(1), card(2), card(3)] })
    const first = open('/set/set-1/test')
    await startAndAnswer(user)
    first.unmount()

    open('/set/set-1/test')
    expect(await screen.findByText('Đã mở lại bài bạn đang làm dở.')).toBeInTheDocument()
    expect(screen.getByLabelText('Câu trả lời cho câu 1')).toHaveValue('câu trả lời')
  })

  it('is offered on the set page for as long as it can be opened', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: [card(1), card(2), card(3)] })
    const before = open('/set/set-1')
    await screen.findByRole('link', { name: /Kiểm tra/ })
    expect(screen.queryByRole('link', { name: 'Làm tiếp' })).not.toBeInTheDocument()
    before.unmount()
    const test = open('/set/set-1/test')
    await startAndAnswer(user)
    test.unmount()

    const page = open('/set/set-1')
    expect(await screen.findByText('Bài kiểm tra đang làm dở: 1/3 câu')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Làm tiếp' }))
    expect(await screen.findByLabelText('Câu trả lời cho câu 1')).toHaveValue('câu trả lời')
    page.unmount()

    // The questions copy the cards, so this test is no longer valid.
    const set = (await getSet('set-1'))!
    await saveSet({ ...set, terms: set.terms.map((term) => ({ ...term, definition: 'khác' })) })
    open('/set/set-1')
    await screen.findByRole('link', { name: /Kiểm tra/ })
    expect(screen.queryByRole('link', { name: 'Làm tiếp' })).not.toBeInTheDocument()
  })

  it('is gone once given up', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: [card(1), card(2), card(3)] })
    const first = open('/set/set-1/test')
    await startAndAnswer(user)
    await user.click(screen.getByRole('button', { name: 'Thoát' }))
    await user.click(await screen.findByRole('button', { name: 'Bỏ bài' }))
    first.unmount()

    open('/set/set-1/test')
    expect(await screen.findByRole('button', { name: 'Bắt đầu làm bài' })).toBeInTheDocument()
  })

  it('is dropped when the cards it asks about were edited', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: [card(1), card(2), card(3)] })
    const first = open('/set/set-1/test')
    await startAndAnswer(user)
    first.unmount()
    const set = (await getSet('set-1'))!
    await saveSet({ ...set, terms: set.terms.map((term) => ({ ...term, definition: 'khác' })) })

    open('/set/set-1/test')
    expect(await screen.findByRole('button', { name: 'Bắt đầu làm bài' })).toBeInTheDocument()
  })
})

describe('flashcards', () => {
  it('continues at the card the set was left at, and can start over', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: [card(1), card(2), card(3)] })
    const first = open('/set/set-1/flashcards')
    expect(await screen.findByText('1 / 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thẻ tiếp theo' }))
    expect(await screen.findByText('2 / 3')).toBeInTheDocument()
    first.unmount()

    const second = open('/set/set-1/flashcards')
    expect(await screen.findByText('2 / 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Từ đầu' }))
    expect(await screen.findByText('1 / 3')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Từ đầu' })).not.toBeInTheDocument()
    second.unmount()

    open('/set/set-1/flashcards')
    expect(await screen.findByText('1 / 3')).toBeInTheDocument()
  })

  it('offers the way back after starting over, also on the next visit', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: [card(1), card(2), card(3)] })
    const first = open('/set/set-1/flashcards')
    const next = await screen.findByRole('button', { name: 'Thẻ tiếp theo' })
    await user.click(next)
    await user.click(screen.getByRole('button', { name: 'Thẻ tiếp theo' }))
    await user.click(screen.getByRole('button', { name: 'Từ đầu' }))
    expect(await screen.findByText('1 / 3')).toBeInTheDocument()
    first.unmount()

    open('/set/set-1/flashcards')
    await user.click(await screen.findByRole('button', { name: 'Về thẻ 3' }))
    expect(await screen.findByText('3 / 3')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Về thẻ/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Từ đầu' })).toBeInTheDocument()
  })

  it('returns to the place when shuffling is turned off again', async () => {
    const user = userEvent.setup()
    // As stored by the first version of this feature.
    localStorage.setItem('manabi-place:set-1', 't2')
    await seedSet({ terms: [card(1), card(2), card(3)] })
    open('/set/set-1/flashcards')
    expect(await screen.findByText('2 / 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tùy chọn' }))
    await user.click(screen.getByRole('switch', { name: /trộn thẻ/i }))
    expect(await screen.findByText('1 / 3')).toBeInTheDocument()
    await user.click(screen.getByRole('switch', { name: /trộn thẻ/i }))
    expect(await screen.findByText('2 / 3')).toBeInTheDocument()
  })

  it('forgets the place when progress is reset', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: [card(1), card(2), card(3)] })
    const first = open('/set/set-1/flashcards')
    await user.click(await screen.findByRole('button', { name: 'Thẻ tiếp theo' }))
    await screen.findByText('2 / 3')
    first.unmount()
    await resetProgress('set-1')

    open('/set/set-1/flashcards')
    expect(await screen.findByText('1 / 3')).toBeInTheDocument()
  })

  it('judges one card for a double tap', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: [card(1), card(2), card(3)] })
    open('/set/set-1/flashcards')
    await user.dblClick(await screen.findByRole('button', { name: 'Đã nhớ' }))
    expect(await screen.findByText('2 / 3')).toBeInTheDocument()
    expect(screen.getByText('Đã nhớ 1 · Chưa nhớ 0')).toBeInTheDocument()
  })
})

describe('cards missing a side', () => {
  it('are left out of studying and pointed out on the set page', async () => {
    await seedSet({
      terms: [card(1), { ...card(2), definition: ' ' }, card(3), { ...card(4), term: '' }],
    })
    const study = open('/set/set-1/flashcards')
    expect(await screen.findByText('1 / 2')).toBeInTheDocument()
    study.unmount()

    open('/set/set-1')
    expect(
      await screen.findByText('2 thẻ còn thiếu một mặt nên chưa được đưa vào khi học.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Bổ sung' })).toHaveAttribute('href', '/set/set-1/edit')
    expect((await getSet('set-1'))!.terms).toHaveLength(4)
  })
})

describe('progress shown', () => {
  it('counts cards marked as remembered apart from mastered ones', async () => {
    await seedSet({ terms: [card(1), card(2), card(3)] })
    await setKnown('set-1', 't1', true)
    await setKnown('set-1', 't2', true)
    await recordAnswer('set-1', 't3', true)

    const home = open('/')
    expect(
      await screen.findByText(/Đã thuộc 0\/3 thẻ · Đang học 1 · Đã nhớ 2 khi lật thẻ/),
    ).toBeInTheDocument()
    home.unmount()

    open('/set/set-1')
    expect(await screen.findByText('Đang học 1 · Đã nhớ 2 khi lật thẻ')).toBeInTheDocument()
    // The explanation waits behind a button that also works without a mouse.
    const explanation = screen.getByText(/được tính là đã thuộc khi/)
    expect(explanation).not.toBeVisible()
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'Cách tính “Đã thuộc” và “Đã nhớ”' }).focus()
    await user.keyboard('{Enter}')
    expect(explanation).toBeVisible()
    expect(document.activeElement).toHaveAttribute('aria-expanded', 'true')
  })
})

describe('folders', () => {
  it('open to the sets inside them', async () => {
    const user = userEvent.setup()
    const { createFolder, moveSetToFolder } = await import('../../store/sets')
    const folder = await createFolder('Tiếng Nhật')
    await seedSet({ id: 'in', title: 'Trong thư mục' })
    await seedSet({ id: 'out', title: 'Ngoài thư mục' })
    await moveSetToFolder('in', folder.id)

    open('/library')
    await screen.findByText('Ngoài thư mục')
    await user.click(
      within(screen.getByRole('group', { name: 'Chế độ xem thư viện' })).getByRole('button', {
        name: /thư mục/i,
      }),
    )
    await user.click(await screen.findByRole('link', { name: /tiếng nhật/i }))
    expect(await screen.findByText('Trong thư mục')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Ngoài thư mục')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Bỏ lọc thư mục Tiếng Nhật' }))
    expect(await screen.findByText('Ngoài thư mục')).toBeInTheDocument()
  })

  it('do not filter the library once deleted', async () => {
    await seedSet({ id: 'out', title: 'Vẫn còn đây' })
    open('/library?folder=da-xoa')
    expect(await screen.findByText('Vẫn còn đây')).toBeInTheDocument()
  })
})
