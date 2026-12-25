import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import SettingsPage from './Settings'
import { clearDb, seedSet } from '../test/helpers'
import { db, getSettings } from '../lib/db'
import { toExport } from '../lib/exportSet'
import { useSettings } from '../store/useSettings'

beforeEach(async () => {
  await clearDb()
  useSettings.setState({ loaded: true })
})

const renderPage = () =>
  render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>,
  )

describe('Settings', () => {
  it('persists a settings change to the database', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('switch', { name: /bỏ qua lỗi gõ nhỏ/i }))
    await waitFor(async () => {
      expect((await getSettings()).typoTolerance).toBe(false)
    })
  })

  it('switches the theme and applies it to the document', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Tối' }))
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('dark')
    })
  })

  it('persists the chosen review session size', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: '50' }))
    await waitFor(async () => {
      expect((await getSettings()).reviewSize).toBe(50)
    })
  })

  it('imports a set from a backup file', async () => {
    const user = userEvent.setup()
    const set = await seedSet()
    const file = new File([JSON.stringify(toExport(set))], 'set.json', {
      type: 'application/json',
    })
    renderPage()

    await user.upload(screen.getByLabelText(/tệp sao lưu/i, { selector: 'input' }), file)
    expect(await screen.findByText(/đã khôi phục 1 bộ thẻ/i)).toBeInTheDocument()
    await waitFor(async () => {
      expect(await db.sets.count()).toBe(2)
    })
  })

  it('reports a helpful error for a file that is not an export', async () => {
    const user = userEvent.setup()
    const file = new File([JSON.stringify({ nope: true })], 'other.json', {
      type: 'application/json',
    })
    renderPage()

    await user.upload(screen.getByLabelText(/tệp sao lưu/i, { selector: 'input' }), file)
    expect(
      await screen.findByText(/không phải bản sao lưu hoặc bộ thẻ của manabi/i),
    ).toBeInTheDocument()
  })

  it('requires confirmation before deleting everything', async () => {
    const user = userEvent.setup()
    await seedSet()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Xóa dữ liệu' }))
    expect(await screen.findByText('Xóa toàn bộ dữ liệu?')).toBeInTheDocument()
    expect(await db.sets.count()).toBe(1)

    await user.click(screen.getByRole('button', { name: /hủy/i }))
    expect(await db.sets.count()).toBe(1)

    await user.click(screen.getByRole('button', { name: 'Xóa dữ liệu' }))
    await user.click(await screen.findByRole('button', { name: /xóa tất cả/i }))
    await waitFor(async () => {
      expect(await db.sets.count()).toBe(0)
    })
  })

  it('exports the library as a downloadable file', async () => {
    const user = userEvent.setup()
    await seedSet()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    URL.createObjectURL = vi.fn(() => 'blob:test')
    URL.revokeObjectURL = vi.fn()

    renderPage()
    await user.click(screen.getByRole('button', { name: /tải tệp sao lưu/i }))
    await waitFor(() => {
      expect(click).toHaveBeenCalled()
    })
    click.mockRestore()
  })
})
