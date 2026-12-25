import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Flashcards from './Flashcards'
import Learn from './Learn'
import Spell from './Spell'
import Write from './Write'
import { clearDb, renderAtSetRoute, seedSet, setSettings } from '../../test/helpers'
import { loadProgress } from '../../store/progress'

const SCHOOL = { id: 'a', term: '学校', definition: 'Trường học', reading: 'がっこう', starred: false }

const spoken = vi.spyOn(window.speechSynthesis, 'speak')

beforeEach(async () => {
  spoken.mockClear()
  await clearDb()
  await seedSet({ termLang: 'ja-JP', defLang: 'vi-VN', terms: [SCHOOL] })
})

const correctCount = async () => (await loadProgress('set-1')).get('a')?.correct ?? 0

describe('readings while studying', () => {
  it('shows on the back of the card only, and is what the voice reads', async () => {
    const user = userEvent.setup()
    renderAtSetRoute(<Flashcards />, 'flashcards')
    await screen.findByText('学校')
    await user.click(screen.getByRole('button', { name: 'Đọc thành tiếng' }))
    expect((spoken.mock.lastCall![0] as SpeechSynthesisUtterance).text).toBe('がっこう')
    // The back is in the page all along, turned away.
    expect(screen.getAllByText('がっこう')).toHaveLength(1)
  })

  it('counts kana as right in Write and then shows the kanji', async () => {
    const user = userEvent.setup()
    await setSettings({ promptSide: 'definition' })
    renderAtSetRoute(<Write />, 'write')
    await user.type(await screen.findByLabelText('Câu trả lời của bạn'), 'がっこう{Enter}')
    expect(await screen.findByText('学校')).toBeInTheDocument()
    expect(screen.getByText('がっこう')).toBeInTheDocument()
    expect(await correctCount()).toBe(1)
  })

  it('does not give the reading away before the answer', async () => {
    await seedSet({
      termLang: 'ja-JP',
      defLang: 'vi-VN',
      terms: ['a', 'b', 'c', 'd'].map((id) => ({ ...SCHOOL, id, term: `学校${id}`, definition: `Nghĩa ${id}` })),
    })
    const user = userEvent.setup()
    renderAtSetRoute(<Learn />, 'learn')
    await screen.findByTestId('prompt')
    expect(screen.queryByText('がっこう')).toBeNull()
    await user.click(screen.getAllByRole('button', { name: /Nghĩa/ })[0])
    expect(await screen.findByText('がっこう')).toBeInTheDocument()
  })

  it('takes kana in Spell, until kanji are asked for', async () => {
    const user = userEvent.setup()
    const page = renderAtSetRoute(<Spell />, 'spell')
    await user.type(await screen.findByLabelText('Gõ từ bạn nghe được'), 'がっこう{Enter}')
    await waitFor(async () => expect(await correctCount()).toBe(1))
    page.unmount()

    renderAtSetRoute(<Spell />, 'spell')
    await screen.findByLabelText('Gõ từ bạn nghe được')
    await user.click(screen.getByRole('button', { name: 'Tùy chọn' }))
    await user.click(await screen.findByRole('switch', { name: 'Phải viết đúng kanji' }))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.type(screen.getByLabelText('Gõ từ bạn nghe được'), 'がっこう{Enter}')
    expect(await screen.findByText('Cách viết đúng')).toBeInTheDocument()
    expect(await correctCount()).toBe(1)
  })
})
