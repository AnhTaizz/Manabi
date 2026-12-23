import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import EditSet from './EditSet'
import { getSet, listSets, toggleStar } from '../store/sets'
import { clearDb, seedSet } from '../test/helpers'

beforeEach(async () => {
  sessionStorage.clear()
  await clearDb()
})

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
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
