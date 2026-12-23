import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { recordAnswer } from '../store/progress'
import { clearDb, seedSet } from '../test/helpers'

beforeEach(async () => {
  await clearDb()
})

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )

describe('Home', () => {
  it.each(['/', '/home'])('takes a new user straight to the study page at %s', async (path) => {
    open(path)
    expect(
      await screen.findByRole('heading', { name: 'Bắt đầu với bộ thẻ đầu tiên' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Nhập dữ liệu' })).toHaveAttribute(
      'href',
      '/create?import=1',
    )
    expect(screen.getByRole('link', { name: 'Tự nhập từng thẻ' })).toHaveAttribute(
      'href',
      '/create',
    )
    expect(screen.getByRole('navigation', { name: 'Điều hướng chính' })).toBeInTheDocument()
  })

  it('offers the newest set when nothing has been studied', async () => {
    await seedSet()
    open('/')
    expect(await screen.findByText('Sẵn sàng để học')).toBeInTheDocument()
    expect(screen.getByText('Cell Biology')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Thẻ ghi nhớ' })).toHaveAttribute(
      'href',
      '/set/set-1/flashcards',
    )
  })

  it('puts the set studied last first, ahead of one edited later', async () => {
    await seedSet({ id: 'studied', title: 'Đang học dở', updatedAt: 1 })
    await seedSet({ id: 'edited', title: 'Vừa chỉnh sửa' })
    await recordAnswer('studied', 't1', true)
    open('/')
    expect(await screen.findByText('Học gần đây')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Thẻ ghi nhớ' })).toHaveAttribute(
      'href',
      '/set/studied/flashcards',
    )
  })
})
