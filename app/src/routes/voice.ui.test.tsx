import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SetDetail from './SetDetail'
import Spell from './modes/Spell'
import { writeDraft, writeImport } from '../lib/draft'
import { DEFAULT_IMPORT_OPTIONS } from '../lib/parseImport'
import { clearDb, renderAtSetRoute, seedSet } from '../test/helpers'
import type { StudySet } from '../lib/types'

const voice = (lang: string) => ({ lang }) as SpeechSynthesisVoice
let changed: () => void = () => {}
let set: StudySet

/** The browser reports its voices, as it does some time after loading. */
const voicesArrive = (...langs: string[]) =>
  act(() => {
    vi.spyOn(window.speechSynthesis, 'getVoices').mockReturnValue(langs.map(voice))
    changed()
  })

beforeEach(async () => {
  vi.spyOn(window.speechSynthesis, 'addEventListener').mockImplementation(
    (_: string, listener: unknown) => void (changed = listener as () => void),
  )
  await clearDb()
  set = await seedSet({
    termLang: 'ja-JP',
    defLang: 'vi-VN',
    terms: [{ id: 'a', term: '学校', definition: 'Trường học', starred: false }],
  })
})
afterEach(() => vi.restoreAllMocks())

const openSet = () =>
  render(
    <MemoryRouter initialEntries={['/set/set-1']}>
      <Routes>
        <Route path="/set/:id" element={<SetDetail />} />
      </Routes>
    </MemoryRouter>,
  )

describe('a device without the voice', () => {
  it('says so in Spell and shows the word instead', async () => {
    renderAtSetRoute(<Spell />, 'spell')
    await screen.findByLabelText('Gõ từ bạn nghe được')
    // Nothing is known until the voices are there.
    expect(screen.queryByText(/chưa có giọng đọc/)).toBeNull()
    expect(screen.queryByText('学校')).toBeNull()

    voicesArrive('en-US', 'vi-VN')
    expect(screen.getByText(/chưa có giọng đọc tiếng Nhật/)).toBeInTheDocument()
    expect(screen.getByText('学校')).toBeInTheDocument()

    voicesArrive('en-US', 'ja_JP')
    expect(screen.queryByText(/chưa có giọng đọc/)).toBeNull()
  })

  it('says so on the page of the set', async () => {
    openSet()
    await screen.findByText('学校')
    voicesArrive('en-US')
    expect(screen.getByText(/chưa có giọng đọc tiếng Nhật/)).toBeInTheDocument()
  })
})

describe('unsaved work on a set', () => {
  it('is mentioned on its page', async () => {
    writeDraft('set-1', { set, chosen: { term: false, definition: false }, removed: [] })
    openSet()
    expect(await screen.findByText(/soạn dở chưa lưu/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Soạn tiếp' })).toHaveAttribute('href', '/set/set-1/edit')
  })

  it('includes text left in the import box, and says nothing without either', async () => {
    const page = openSet()
    await screen.findByText('学校')
    expect(screen.queryByText(/soạn dở/)).toBeNull()
    page.unmount()
    writeImport('set-1', { text: 'a\tb', options: DEFAULT_IMPORT_OPTIONS, undo: null })
    openSet()
    expect(await screen.findByText(/soạn dở chưa lưu/)).toBeInTheDocument()
  })
})
