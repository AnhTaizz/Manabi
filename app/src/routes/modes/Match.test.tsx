import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Match from './Match'
import { SAMPLE_PAIRS, clearDb, renderAtSetRoute, seedSet } from '../../test/helpers'
import { loadModeStats, recordModeStats } from '../../store/progress'

beforeEach(async () => {
  await clearDb()
  await seedSet()
})

const render = () => renderAtSetRoute(<Match />, 'match')

const startGame = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: /bắt đầu chơi/i }))
}

/** Clicks every term/definition pair currently on the board. */
async function clearBoard(user: ReturnType<typeof userEvent.setup>) {
  for (const [term, definition] of SAMPLE_PAIRS) {
    const tile = screen.queryByRole('button', { name: term })
    if (!tile) continue
    await user.click(tile)
    await user.click(screen.getByRole('button', { name: definition }))
  }
}

describe('Match', () => {
  it('opens on a start screen and shows how many pairs are in play', async () => {
    render()
    expect(await screen.findByRole('button', { name: /bắt đầu chơi/i })).toBeInTheDocument()
    expect(screen.getByText(/6 cặp trong bộ thẻ này/i)).toBeInTheDocument()
  })

  it('shows a tile for both sides of every pair', async () => {
    const user = userEvent.setup()
    render()
    await startGame(user)
    expect(await screen.findByText(/còn 12 ô/i)).toBeInTheDocument()
  })

  it('clears a matched pair from the board', async () => {
    const user = userEvent.setup()
    render()
    await startGame(user)
    await screen.findByText(/còn 12 ô/i)

    const [term, definition] = SAMPLE_PAIRS[0]
    await user.click(screen.getByRole('button', { name: term }))
    await user.click(screen.getByRole('button', { name: definition }))

    expect(await screen.findByText(/còn 10 ô/i)).toBeInTheDocument()
  })

  it('lets either of two tiles with the same words be picked', async () => {
    const terms = [
      ['cat', 'con mèo'],
      ['kitty', 'con mèo'],
      ['bank', 'ngân hàng'],
      ['bank', 'bờ sông'],
    ].map(([term, definition], i) => ({ id: `t${i}`, term, definition, starred: false }))
    await seedSet({ terms })
    const user = userEvent.setup()
    render()
    await startGame(user)
    await screen.findByText(/còn 8 ô/i)
    const tile = (name: string, n = 0) => screen.getAllByRole('button', { name })[n]

    // Whichever card each tile came from, one order or the other crosses them.
    await user.click(tile('cat'))
    await user.click(tile('con mèo', 1))
    await user.click(tile('kitty'))
    await user.click(screen.getAllByRole('button', { name: 'con mèo' }).find((b) => !b.hasAttribute('disabled'))!)
    await user.click(tile('bank', 1))
    await user.click(tile('ngân hàng'))
    await user.click(screen.getAllByRole('button', { name: 'bank' }).find((b) => !b.hasAttribute('disabled'))!)
    await user.click(tile('bờ sông'))
    await waitFor(async () => expect((await loadModeStats('set-1')).get('match')).toBeDefined())
  })

  it('does not clear a mismatched pair', async () => {
    const user = userEvent.setup()
    render()
    await startGame(user)
    await screen.findByText(/còn 12 ô/i)

    await user.click(screen.getByRole('button', { name: SAMPLE_PAIRS[0][0] }))
    await user.click(screen.getByRole('button', { name: SAMPLE_PAIRS[1][1] }))

    expect(screen.getByText(/còn 12 ô/i)).toBeInTheDocument()
  })

  it('deselects a tile when it is clicked twice', async () => {
    const user = userEvent.setup()
    render()
    await startGame(user)
    await screen.findByText(/còn 12 ô/i)

    const tile = screen.getByRole('button', { name: SAMPLE_PAIRS[0][0] })
    await user.click(tile)
    await user.click(tile)
    // Now pairing with a different definition must still be a mismatch, not a
    // match against the stale selection.
    await user.click(screen.getByRole('button', { name: SAMPLE_PAIRS[1][1] }))
    expect(screen.getByText(/còn 12 ô/i)).toBeInTheDocument()
  })

  it('finishes when the board is clear and records a time', async () => {
    const user = userEvent.setup()
    render()
    await startGame(user)
    await screen.findByText(/còn 12 ô/i)
    await clearBoard(user)

    expect(await screen.findByText(/kỷ lục mới/i)).toBeInTheDocument()
    await waitFor(async () => {
      expect((await loadModeStats('set-1')).get('match')?.bestMs).toBeGreaterThan(0)
    })
  })

  it('shows an existing best time on the start screen', async () => {
    await recordModeStats('set-1', 'match', { ms: 12300 })
    render()
    expect(await screen.findByText(/kỷ lục của bạn:/i)).toBeInTheDocument()
  })
})
