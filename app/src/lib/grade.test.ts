import { describe, expect, it } from 'vitest'
import { acceptedAnswers, diffChars, grade, levenshtein, normalize } from './grade'

describe('normalize', () => {
  it('strips case, accents, punctuation and extra whitespace', () => {
    expect(normalize('  Él  Niño!! ')).toBe('el nino')
    expect(normalize('photo-synthesis')).toBe('photo synthesis')
  })
})

describe('levenshtein', () => {
  it('measures edit distance', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3)
    expect(levenshtein('same', 'same')).toBe(0)
  })
  it('exits early past the cap', () => {
    expect(levenshtein('abcdefgh', 'zzz', 2)).toBeGreaterThan(2)
  })
})

describe('acceptedAnswers', () => {
  it('accepts slash and parenthesis alternatives', () => {
    const answers = acceptedAnswers('cat/kitty (feline)')
    expect(answers).toContain('cat')
    expect(answers).toContain('kitty')
    expect(answers).toContain('feline')
  })
})

describe('grade', () => {
  it('accepts exact and normalized matches', () => {
    expect(grade('Mitochondria', 'mitochondria')).toBe('correct')
    expect(grade('the mitochondria', 'mitochondria')).toBe('correct')
    expect(grade('el niño', 'El Niño')).toBe('correct')
  })

  it('accepts any listed alternative', () => {
    expect(grade('kitty', 'cat/kitty')).toBe('correct')
    expect(grade('feline', 'cat (feline)')).toBe('correct')
  })

  it('flags near misses as typos rather than failing them', () => {
    expect(grade('mitochondira', 'mitochondria')).toBe('typo')
    expect(grade('photosynthsis', 'photosynthesis')).toBe('typo')
  })

  it('rejects wrong answers', () => {
    expect(grade('chloroplast', 'mitochondria')).toBe('incorrect')
    expect(grade('', 'mitochondria')).toBe('incorrect')
  })

  it('does not forgive typos on very short answers', () => {
    expect(grade('cot', 'cat')).toBe('incorrect')
  })

  it('can run with typo tolerance disabled', () => {
    expect(grade('mitochondira', 'mitochondria', false)).toBe('incorrect')
  })
})

describe('grade in Vietnamese', () => {
  const vi = { lang: 'vi-VN' }

  it.each([
    ['ma', 'má'],
    ['ban', 'bạn'],
    ['dau', 'đau'],
    ['nghỉ', 'nghĩ'],
    ['truong', 'trường'],
  ])('takes %s for another word than %s', (typed, expected) => {
    expect(grade(typed, expected, true, vi)).toBe('incorrect')
    expect(grade(typed, expected, false, vi)).toBe('incorrect')
  })

  it('only reminds of a mark missing from a longer answer, and only when typos are forgiven', () => {
    expect(grade('trường hoc', 'trường học', true, vi)).toBe('typo')
    expect(grade('giao vien', 'Giáo viên', true, vi)).toBe('typo')
    expect(grade('trường hoc', 'trường học', false, vi)).toBe('incorrect')
    expect(grade('giao vien', 'Giáo viên', false, vi)).toBe('incorrect')
  })

  it('accepts both places a tone can be written, and text split into marks', () => {
    expect(grade('hoà bình', 'hòa bình', false, vi)).toBe('correct')
    expect(grade('khỏe', 'khoẻ', false, vi)).toBe('correct')
    expect(grade('trường học'.normalize('NFD'), 'Trường học', false, vi)).toBe('correct')
  })

  it('keeps words that look like foreign articles', () => {
    expect(grade('toàn', 'an toàn', false, vi)).toBe('incorrect')
    expect(grade('hét', 'la hét', false, vi)).toBe('incorrect')
  })

  it('goes by the letters when the set has the wrong language', () => {
    expect(grade('ban', 'bạn', false, { lang: 'en-US' })).toBe('incorrect')
  })

  it('still accepts the alternatives and skips the notes', () => {
    expect(grade('trường học', 'trường học (nơi học)', false, vi)).toBe('correct')
    expect(grade('cô', 'cô, dì', false, vi)).toBe('correct')
  })
})

describe('grade in Japanese', () => {
  const ja = { lang: 'ja-JP' }

  it.each([
    ['か', 'が'],
    ['かっこう', 'がっこう'],
    ['がこう', 'がっこう'],
    ['おばさん', 'おばあさん'],
    ['コーヒ', 'コーヒー'],
    ['ビョウイン', 'びょういん'],
    ['がっこう', '学校'],
    ['先生', '学生'],
  ])('takes %s for another word than %s', (typed, expected) => {
    expect(grade(typed, expected, true, ja)).toBe('incorrect')
  })

  it.each([
    ['学校', '学校（がっこう）'],
    ['がっこう', '学校（がっこう）'],
    ['がっこう', '学校【がっこう】'],
    ['きょう', '今日、きょう'],
    ['ＪＲ', 'JR'],
    ['ｶﾞｯｺｳ', 'ガッコウ'],
    ['おはようございます', 'おはようございます。'],
    ['が'.normalize('NFD'), 'が'],
    ['食べる', '食(た)べる'],
    ['茶', '(お)茶'],
  ])('accepts %s for %s', (typed, expected) => {
    expect(grade(typed, expected, false, ja)).toBe('correct')
  })

  it('does not take the kana written inside a word for the word', () => {
    expect(grade('た', '食(た)べる', false, ja)).toBe('incorrect')
    expect(grade('お', '(お)茶', false, ja)).toBe('incorrect')
  })

  it('accepts the reading, unless kanji are asked for', () => {
    const card = { ...ja, reading: 'がっこう' }
    expect(grade('がっこう', '学校', false, card)).toBe('correct')
    expect(grade('かっこう', '学校', true, card)).toBe('incorrect')
    expect(grade('がっこう', '学校', false, { ...card, kanjiOnly: true })).toBe('incorrect')
    expect(grade('がっこう', '学校（がっこう）', false, { ...ja, kanjiOnly: true })).toBe('incorrect')
    expect(grade('学校', '学校', false, { ...card, kanjiOnly: true })).toBe('correct')
    // Nothing to write in kanji here.
    expect(grade('ありがとう', 'ありがとう', false, { ...ja, kanjiOnly: true })).toBe('correct')
  })

  it('never takes an English transcription for the word', () => {
    expect(grade('/skuːl/', 'school', true, { lang: 'en-US', reading: '/skuːl/' })).toBe('incorrect')
  })
})

describe('grade in English', () => {
  it('still ignores accents nobody can type', () => {
    expect(grade('resume', 'résumé', false, { lang: 'en-US' })).toBe('correct')
  })
})

describe('diffChars in Vietnamese', () => {
  it('shows a missing mark where marks matter', () => {
    expect(diffChars('ban', 'bạn', 'vi-VN').map((d) => d.ok)).toEqual([true, false, true])
  })

  it('marks the first wrong character', () => {
    const diff = diffChars('helo', 'hello')
    expect(diff.map((d) => d.ok)).toEqual([true, true, true, false])
  })
})

it('does not take romaji for the answer, also when it is the reading', () => {
  const options = { lang: 'ja-JP', reading: 'gakkou' }
  expect(grade('gakkou', '学校', true, options)).toBe('incorrect')
  expect(grade('学校', '学校', true, options)).toBe('correct')
})
