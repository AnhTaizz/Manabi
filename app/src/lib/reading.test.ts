import { beforeEach, describe, expect, it } from 'vitest'
import { exportLibrary, importBackup } from './backup'
import { getSettings, saveSettings } from './db'
import { toCsv, toExport } from './exportSet'
import { parseImport, tidyPaste, toImportText } from './parseImport'
import { readingSide, spokenText } from './reading'
import { filterSets } from './search'
import { decodeSet, encodeSet, payloadToSet } from './shareLink'
import { getSet, saveSet } from '../store/sets'
import { clearDb, seedSet } from '../test/helpers'
import type { StudySet } from './types'

const ja = { termLang: 'ja-JP', defLang: 'vi-VN' }
const cards = (text: string) =>
  parseImport(text).map(({ term, definition, reading }) => [term, definition, reading])

describe('importing readings', () => {
  it('finds the kana in the middle or the last column', () => {
    const expected = [
      ['学校', 'Trường học', 'がっこう'],
      ['先生', 'Giáo viên', 'せんせい'],
    ]
    expect(cards('学校\tがっこう\tTrường học\n先生\tせんせい\tGiáo viên')).toEqual(expected)
    expect(cards('学校\tTrường học\tがっこう\n先生\tGiáo viên\tせんせい')).toEqual(expected)
  })

  it('finds a transcription and leaves out an empty one', () => {
    expect(cards('school\ttrường học\t/skuːl/\ncat\tcon mèo')).toEqual([
      ['school', 'trường học', '/skuːl/'],
      ['cat', 'con mèo', undefined],
    ])
    expect('reading' in parseImport('cat\tcon mèo')[0]).toBe(false)
  })

  it('keeps any other third column in the definition, as before', () => {
    expect(cards('cat\tcon mèo\tThe cat sleeps.')).toEqual([
      ['cat', 'con mèo\tThe cat sleeps.', undefined],
    ])
  })

  it('reads a table from a chat assistant', () => {
    const tidy = tidyPaste('| Từ | Cách đọc | Nghĩa |\n|---|---|---|\n| 学校 | がっこう | Trường học |')!
    expect(cards(tidy.text)).toEqual([['学校', 'Trường học', 'がっこう']])
  })

  it('round-trips as text', () => {
    const terms = parseImport('学校\tTrường học\tがっこう')
    expect(cards(toImportText(terms))).toEqual([['学校', 'Trường học', 'がっこう']])
  })
})

describe('keeping readings', () => {
  let set: StudySet
  const reading = (from: StudySet | undefined) => from?.terms.map((term) => term.reading)

  beforeEach(async () => {
    await clearDb()
    set = await seedSet({ ...ja, terms: parseImport('学校\tTrường học\tがっこう\nはい\tVâng') })
  })

  it('survives a share link, which an older version can still open', async () => {
    const result = await decodeSet(await encodeSet(set))
    if (!result.ok) throw new Error(result.error)
    expect(result.payload.c.every((pair) => pair.length === 2)).toBe(true)
    expect(reading(payloadToSet(result.payload))).toEqual(['がっこう', undefined])
  })

  it('opens a link made before there were readings', () => {
    const old = { v: 1 as const, t: 'A', d: '', tl: 'ja-JP', dl: 'vi-VN', c: [['a', 'b']] as [string, string][] }
    expect(reading(payloadToSet(old))).toEqual([undefined])
  })

  it('survives a backup and a restore', async () => {
    const file = JSON.stringify(await exportLibrary())
    await clearDb()
    expect((await importBackup(file)).ok).toBe(true)
    expect(reading(await getSet(set.id))).toEqual(['がっこう', undefined])
  })

  it('keeps the kanji setting through a backup too', async () => {
    await saveSettings({ kanjiOnly: true })
    const file = JSON.stringify(await exportLibrary())
    await saveSettings({ kanjiOnly: false })
    await importBackup(file)
    expect((await getSettings()).kanjiOnly).toBe(true)
  })

  it('is in the exported files, and leaves files without readings as they were', () => {
    expect(toExport(set).terms[0].reading).toBe('がっこう')
    expect('reading' in toExport(set).terms[1]).toBe(false)
    expect(toCsv(set).split('\n')[1]).toBe('学校,Trường học,false,がっこう')
    const plain = { ...set, terms: set.terms.slice(1) }
    expect(toCsv(plain).split('\n')[0]).toBe('term,definition,starred')
  })

  it('is trimmed on saving and dropped when empty', async () => {
    const [a, b] = set.terms
    await saveSet({ ...set, terms: [{ ...a, reading: ' がっこう ' }, { ...b, reading: '  ' }] })
    const saved = await getSet(set.id)
    expect(reading(saved)).toEqual(['がっこう', undefined])
    expect('reading' in saved!.terms[1]).toBe(false)
  })

  it('can be searched for', () => {
    expect(filterSets([set], 'がっこう')).toHaveLength(1)
  })
})

describe('using readings', () => {
  const term = { id: 'a', term: '学校', definition: 'Trường học', reading: 'がっこう、がくこう', starred: false }

  it('belongs to the Japanese side', () => {
    expect(readingSide(ja)).toBe('term')
    expect(readingSide({ termLang: 'vi-VN', defLang: 'ja-JP' })).toBe('definition')
    expect(readingSide({ termLang: 'en-US', defLang: 'vi-VN' })).toBe('term')
  })

  it('is what gets read aloud, for kana only', () => {
    expect(spokenText(ja, term, 'term')).toBe('がっこう')
    expect(spokenText(ja, term, 'definition')).toBe('Trường học')
    const school = { ...term, term: 'school', reading: '/skuːl/' }
    expect(spokenText({ termLang: 'en-US', defLang: 'vi-VN' }, school, 'term')).toBe('school')
  })
})
