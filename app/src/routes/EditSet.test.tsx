import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import EditSet from './EditSet'
import { getSet, listSets, toggleStar } from '../store/sets'
import { clearDb, makeTerms, seedSet } from '../test/helpers'

beforeEach(async () => {
  sessionStorage.clear()
  await clearDb()
})

/** The browser's own buttons, which the app never sees being pressed. */
function BrowserButtons() {
  const navigate = useNavigate()
  return (
    <>
      <button onClick={() => navigate(-1)}>Back</button>
      <button onClick={() => navigate(1)}>Forward</button>
    </>
  )
}

const open = (path: string, state?: unknown) =>
  render(
    <MemoryRouter
      initialEntries={['/', { pathname: path.split('?')[0], search: path.split('?')[1], state }]}
    >
      <BrowserButtons />
      <Routes>
        <Route path="/" element={<h1>Home page</h1>} />
        <Route path="/create" element={<EditSet />} />
        <Route path="/set/:id/edit" element={<EditSet />} />
        <Route path="/set/:id" element={<h1>Set page</h1>} />
      </Routes>
    </MemoryRouter>,
  )

const paste = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  await user.click(await screen.findByLabelText('Dữ liệu cần nhập'))
  await user.paste(text)
}

describe('EditSet', () => {
  it('opens the import dialog from the home page and picks a Japanese voice', async () => {
    const user = userEvent.setup()
    open('/create?import=1')
    await paste(user, '学校\tTrường học\n先生\tGiáo viên')
    await user.click(screen.getByRole('button', { name: 'Nhập 2 thẻ' }))
    await user.type(screen.getByLabelText('Tên bộ thẻ'), 'N5')
    await user.click(screen.getByRole('button', { name: 'Lưu bộ thẻ' }))

    await screen.findByRole('heading', { name: 'Set page' })
    const [saved] = await listSets()
    expect(saved.termLang).toBe('ja-JP')
    expect(saved.terms.map((term) => term.term)).toEqual(['学校', '先生'])
  })

  it('takes readings from a third column and lets them be corrected', async () => {
    const user = userEvent.setup()
    open('/create?import=1')
    await paste(user, '学校\tがっこう\tTrường học\n先生\tせんせえ\tGiáo viên')
    await user.click(screen.getByRole('button', { name: 'Nhập 2 thẻ' }))
    await user.type(screen.getByLabelText('Tên bộ thẻ'), 'N5')
    expect(screen.getByLabelText('Cách đọc 1')).toHaveValue('がっこう')
    await user.clear(screen.getByLabelText('Cách đọc 2'))
    await user.type(screen.getByLabelText('Cách đọc 2'), 'せんせい')
    await user.click(screen.getByRole('button', { name: 'Lưu bộ thẻ' }))

    await screen.findByRole('heading', { name: 'Set page' })
    const [saved] = await listSets()
    expect(saved.terms.map((term) => [term.definition, term.reading])).toEqual([
      ['Trường học', 'がっこう'],
      ['Giáo viên', 'せんせい'],
    ])
  })

  it('offers readings to an English set only when asked', async () => {
    const user = userEvent.setup()
    await seedSet()
    open('/set/set-1/edit')
    await screen.findByLabelText('Thuật ngữ 1')
    expect(screen.queryByLabelText('Cách đọc 1')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Thêm cách đọc' }))
    expect(screen.getByLabelText('Cách đọc 1')).toBeInTheDocument()
  })

  it('warns about a wrong separator and fixes it in one click', async () => {
    const user = userEvent.setup()
    open('/create?import=1')
    await paste(user, 'resilient - kiên cường\nthorough - kỹ lưỡng')
    expect(screen.getByText(/chưa tách được định nghĩa/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^dùng/i }))
    expect(screen.queryByText(/chưa tách được định nghĩa/i)).not.toBeInTheDocument()
    expect(screen.getByText('kiên cường')).toBeInTheDocument()
  })

  it('says how many pasted cards miss a side, on the button too', async () => {
    const user = userEvent.setup()
    open('/create?import=1')
    await paste(user, 'a|1\n|2\nc|3\nd|4\ne|5')
    await user.click(screen.getByRole('button', { name: 'Dùng dấu |' }))
    expect(screen.getByText(/^1 thẻ thiếu một mặt/)).toBeInTheDocument()
    expect(screen.getByText('Thiếu thuật ngữ')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nhập 5 thẻ (1 thẻ thiếu)' })).toBeInTheDocument()
  })

  it('turns a table copied from a chat assistant into cards on request', async () => {
    const user = userEvent.setup()
    open('/create?import=1')
    await paste(user, 'Bảng đây:\n| Từ | Nghĩa |\n|---|---|\n| 学校 | Trường học |\n| 先生 | Giáo viên |')
    await user.click(screen.getByRole('button', { name: 'Chuyển thành thẻ' }))
    expect(screen.getByText('Đã chuyển thành thẻ và bỏ 1 dòng: “Bảng đây:”.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hoàn tác' }))
    expect(screen.getByLabelText<HTMLTextAreaElement>('Dữ liệu cần nhập').value).toMatch(/^Bảng đây:/)
    await user.click(screen.getByRole('button', { name: 'Chuyển thành thẻ' }))
    expect(screen.getByLabelText('Dữ liệu cần nhập')).toHaveValue(
      '学校\tTrường học\n先生\tGiáo viên',
    )
    expect(screen.getByRole('button', { name: 'Nhập 2 thẻ' })).toBeInTheDocument()
  })

  it('offers to turn CSV and a table with romaji into cards, and says what it left out', async () => {
    const user = userEvent.setup()
    open('/create?import=1')
    await paste(user, 'term,definition\n"run, running","chạy, đang chạy"\ndog,con chó')
    expect(screen.getByText(/Có vẻ đây là bảng CSV/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Chuyển thành thẻ' }))
    expect(screen.getByText('Đã chuyển thành thẻ và bỏ 1 dòng: “term,definition”.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nhập 2 thẻ' })).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Dữ liệu cần nhập'))
    await paste(user, '学校\tがっこう\tgakkou\ttrường học\n駅\tえき\teki\tnhà ga')
    await user.click(screen.getByRole('button', { name: 'Chuyển thành thẻ' }))
    expect(screen.getByText('Đã chuyển thành thẻ. Cột romaji được bỏ vì đã có kana.')).toBeInTheDocument()
    expect(screen.getByText('がっこう')).toBeInTheDocument()
  })

  it('closes the dialog on Back and keeps what was pasted', async () => {
    const user = userEvent.setup()
    open('/create?import=1')
    await paste(user, 'a - 1\nb - 2')
    await user.click(screen.getByRole('button', { name: 'Gạch ngang' }))
    await user.click(screen.getByText('Back'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Tên bộ thẻ')).toBeInTheDocument()

    await user.click(screen.getByText('Forward'))
    expect(await screen.findByLabelText('Dữ liệu cần nhập')).toHaveValue('a - 1\nb - 2')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Nhập dữ liệu (còn dở)' }))
    expect(await screen.findByLabelText('Dữ liệu cần nhập')).toHaveValue('a - 1\nb - 2')
    expect(screen.getByRole('button', { name: 'Gạch ngang' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Nhập 2 thẻ' })).toBeInTheDocument()
    await user.click(screen.getByText('Back'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(screen.getByText('Back'))
    expect(await screen.findByRole('heading', { name: 'Home page' })).toBeInTheDocument()
  })

  it('keeps the box through a reload, for its own set only, until told to drop it', async () => {
    const user = userEvent.setup()
    await seedSet()
    const first = open('/create?import=1')
    await paste(user, 'riêng\tcủa bộ mới')
    first.unmount()

    const other = open('/set/set-1/edit')
    await user.click(await screen.findByRole('button', { name: 'Nhập dữ liệu' }))
    expect(await screen.findByLabelText('Dữ liệu cần nhập')).toHaveValue('')
    other.unmount()

    open('/create?import=1')
    expect(await screen.findByLabelText('Dữ liệu cần nhập')).toHaveValue('riêng\tcủa bộ mới')
    await user.click(screen.getByRole('button', { name: 'Bỏ nội dung' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Nhập dữ liệu' }))
    expect(await screen.findByLabelText('Dữ liệu cần nhập')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Hủy' })).toBeInTheDocument()
  })

  it('leaves text waiting in the box with the set it was saved with, not the next one', async () => {
    const user = userEvent.setup()
    const first = open('/create?import=1')
    await paste(user, '学校\tTrường học\n先生\tGiáo viên')
    await user.click(screen.getByRole('button', { name: 'Nhập 2 thẻ' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Nhập dữ liệu' }))
    await paste(user, 'còn dở')
    await user.keyboard('{Escape}')
    await user.type(screen.getByLabelText('Tên bộ thẻ'), 'N5')
    await user.click(screen.getByRole('button', { name: 'Lưu bộ thẻ' }))
    await screen.findByRole('heading', { name: 'Set page' })
    first.unmount()

    const [saved] = await listSets()
    const next = open('/create')
    expect(await screen.findByRole('button', { name: 'Nhập dữ liệu' })).toBeInTheDocument()
    next.unmount()
    open(`/set/${saved.id}/edit`)
    expect(await screen.findByRole('button', { name: 'Nhập dữ liệu (còn dở)' })).toBeInTheDocument()
  })

  it('takes back deleted cards one by one, whole and in place', async () => {
    const user = userEvent.setup()
    await seedSet()
    await toggleStar('set-1', 't2')
    const before = (await getSet('set-1'))!.terms
    const first = open('/set/set-1/edit')
    await user.click(await screen.findByRole('button', { name: 'Xóa thẻ 2' }))
    expect(screen.getByText('Đã xóa “ribosome”')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Xóa thẻ/ })).toHaveLength(5))
    await user.click(screen.getByRole('button', { name: 'Xóa thẻ 2' }))
    expect(screen.getByText('Đã xóa 2 thẻ, gần nhất là “nucleus”')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Định nghĩa 1'), '!')
    first.unmount()

    // Still possible after coming back to the draft.
    open('/set/set-1/edit')
    await user.click(await screen.findByRole('button', { name: 'Hoàn tác' }))
    await user.click(screen.getByRole('button', { name: 'Hoàn tác' }))
    expect(screen.queryByRole('button', { name: 'Hoàn tác' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Lưu bộ thẻ' }))
    await screen.findByRole('heading', { name: 'Set page' })
    const [head, ...rest] = before
    expect((await getSet('set-1'))!.terms).toEqual([
      { ...head, definition: `${head.definition}!` },
      ...rest,
    ])
    expect(rest[0].starred).toBe(true)
  })

  it('counts a card once when its button is clicked again while it fades out', async () => {
    const user = userEvent.setup()
    await seedSet()
    open('/set/set-1/edit')
    const button = await screen.findByRole('button', { name: 'Xóa thẻ 2' })
    button.click()
    button.click()
    await user.click(await screen.findByRole('button', { name: 'Hoàn tác' }))
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Xóa thẻ/ })).toHaveLength(6))
    expect(screen.queryByRole('button', { name: 'Hoàn tác' })).not.toBeInTheDocument()
  })

  it('follows both languages of a new set, whichever side they are on', async () => {
    const user = userEvent.setup()
    open('/create?import=1')
    await paste(user, 'Trường học\t学校\nGiáo viên\t先生')
    await user.click(screen.getByRole('button', { name: 'Nhập 2 thẻ' }))
    expect(screen.getByLabelText('Ngôn ngữ thuật ngữ')).toHaveValue('vi-VN')
    expect(screen.getByLabelText('Ngôn ngữ định nghĩa')).toHaveValue('ja-JP')
  })

  it('never guesses over a language chosen by hand, not even after a reload', async () => {
    const user = userEvent.setup()
    const first = open('/create')
    await user.selectOptions(await screen.findByLabelText('Ngôn ngữ thuật ngữ'), 'zh-CN')
    first.unmount()

    open('/create?import=1')
    await paste(user, '学校\tTrường học\n先生\tGiáo viên')
    await user.click(screen.getByRole('button', { name: 'Nhập 2 thẻ' }))
    expect(screen.getByLabelText('Ngôn ngữ thuật ngữ')).toHaveValue('zh-CN')
    expect(screen.getByLabelText('Ngôn ngữ định nghĩa')).toHaveValue('vi-VN')
  })

  it('only offers a better language for a set that was already saved', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: makeTerms([['学校', 'Trường học'], ['先生', 'Giáo viên']]) })
    open('/set/set-1/edit')
    expect(await screen.findByText('Định nghĩa có vẻ là Tiếng Việt.')).toBeInTheDocument()
    expect(screen.getByLabelText('Ngôn ngữ định nghĩa')).toHaveValue('en-US')
    await user.click(screen.getByRole('button', { name: 'Đổi sang Tiếng Việt' }))
    await user.click(screen.getByRole('button', { name: 'Lưu bộ thẻ' }))
    await screen.findByRole('heading', { name: 'Set page' })
    expect(await getSet('set-1')).toMatchObject({ defLang: 'vi-VN', termLang: 'en-US' })
  })

  it('goes to the first side still missing, then the next with Enter', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: makeTerms([['a', '1'], ['b', ''], ['c', '3'], ['', '4']]) })
    open('/set/set-1/edit', { fillIn: true })
    await waitFor(() => expect(screen.getByLabelText('Định nghĩa 2')).toHaveFocus())
    expect(screen.getByLabelText('Định nghĩa 2')).toBeInvalid()
    expect(screen.getByText('Thiếu định nghĩa')).toBeInTheDocument()
    await user.keyboard('2{Enter}')
    expect(screen.getByLabelText('Thuật ngữ 4')).toHaveFocus()
    expect(screen.queryByText('Thiếu định nghĩa')).not.toBeInTheDocument()

    // Neither the dialog nor going back from it starts the page over.
    await user.type(screen.getByLabelText('Tên bộ thẻ'), ' mới')
    await user.click(screen.getByRole('button', { name: 'Nhập dữ liệu' }))
    await user.click(screen.getByText('Back'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByText(/đã khôi phục nội dung/i)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Tên bộ thẻ')).toHaveValue('Cell Biology mới')
  })

  it('keeps the line breaks of a card that is edited', async () => {
    const user = userEvent.setup()
    await seedSet({ terms: makeTerms([['a', 'dòng một\ndòng hai'], ['b', '2']]) })
    open('/set/set-1/edit')
    await user.type(await screen.findByLabelText('Định nghĩa 1'), '!')
    await user.click(screen.getByRole('button', { name: 'Lưu bộ thẻ' }))
    await screen.findByRole('heading', { name: 'Set page' })
    expect((await getSet('set-1'))!.terms[0].definition).toBe('dòng một\ndòng hai!')
  })

  it('brings back unsaved work after leaving, and drops it on request', async () => {
    const user = userEvent.setup()
    const first = open('/create')
    await user.type(await screen.findByLabelText('Tên bộ thẻ'), 'Chưa lưu')
    first.unmount()

    open('/create')
    expect(await screen.findByText(/đã khôi phục nội dung/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Tên bộ thẻ')).toHaveValue('Chưa lưu')
    await user.click(screen.getByRole('button', { name: 'Bỏ bản nháp' }))
    await waitFor(() => expect(screen.getByLabelText('Tên bộ thẻ')).toHaveValue(''))
  })

  it('does not undo a star added after the draft was made', async () => {
    const user = userEvent.setup()
    await seedSet()
    const first = open('/set/set-1/edit')
    await user.type(await screen.findByLabelText('Tên bộ thẻ'), ' 2')
    first.unmount()
    const before = (await getSet('set-1'))!.terms[0].starred
    await toggleStar('set-1', 't1')

    open('/set/set-1/edit')
    await user.click(await screen.findByRole('button', { name: 'Lưu bộ thẻ' }))
    await screen.findByRole('heading', { name: 'Set page' })
    const saved = (await getSet('set-1'))!
    expect(saved.title).toMatch(/ 2$/)
    expect(saved.terms[0].starred).toBe(!before)
  })

  it('says what is missing instead of saving an unusable set', async () => {
    const user = userEvent.setup()
    open('/create')
    await user.click(await screen.findByRole('button', { name: 'Lưu bộ thẻ' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Hãy đặt tên cho bộ thẻ.')
    expect(await listSets()).toHaveLength(0)
  })
})
