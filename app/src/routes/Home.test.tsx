import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { db } from '../lib/db'
import { dayOf } from '../lib/schedule'
import { emptyProgress } from '../lib/scheduler'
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

  it('shows the review block with a link to /review when cards are due', async () => {
    await seedSet()
    const now = Date.now()
    const today = dayOf(now)
    await db.progress.put({
      ...emptyProgress('set-1', 't1'),
      seen: 1,
      lastSeen: now,
      review: { step: 0, due: today, last: today - 1 },
    })

    open('/')
    expect(await screen.findByRole('region', { name: 'Ôn hôm nay' })).toBeInTheDocument()
    expect(screen.getByText('1 thẻ đến hạn ôn')).toBeInTheDocument()
    expect(screen.getByText('Từ 1 bộ thẻ')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ôn 1 thẻ' })).toHaveAttribute('href', '/review')
  })

  it('shows the tomorrow line when cards are only due tomorrow', async () => {
    await seedSet()
    const now = Date.now()
    const today = dayOf(now)
    await db.progress.put({
      ...emptyProgress('set-1', 't1'),
      seen: 1,
      lastSeen: now,
      review: { step: 0, due: today + 1, last: today },
    })

    open('/')
    expect(await screen.findByText(/Ngày mai có 1 thẻ/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Ôn hôm nay' })).not.toBeInTheDocument()
  })

  it('shows neither review block nor tomorrow line for a new set', async () => {
    await seedSet()
    open('/')
    expect(await screen.findByText('Sẵn sàng để học')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Ôn hôm nay' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Ngày mai có/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Hôm nay không có thẻ nào cần ôn/)).not.toBeInTheDocument()
  })
})
