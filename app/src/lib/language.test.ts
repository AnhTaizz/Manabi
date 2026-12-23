import { describe, expect, it } from 'vitest'
import { guessLanguage, suggestLanguage } from './language'

describe('guessLanguage', () => {
  it('knows Japanese by kana or kanji, and Vietnamese by its own letters', () => {
    expect(guessLanguage(['学校', '先生'])).toBe('ja-JP')
    expect(guessLanguage(['がっこう', 'テスト', 'JR'])).toBe('ja-JP')
    expect(guessLanguage(['Trường học', 'Giáo viên', 'cam'])).toBe('vi-VN')
    expect(guessLanguage(['Trường học'.normalize('NFD')])).toBe('vi-VN')
    expect(guessLanguage(['Học sinh (学生)', 'Nhà ga (駅)'])).toBe('vi-VN')
  })

  it('needs a real phrase or two before it says English', () => {
    expect(
      guessLanguage(['a small animal', 'the star we orbit', 'full of energy', 'salt water']),
    ).toBe('en-US')
    expect(guessLanguage(['truong hoc', 'giao vien', 'nha ga', 'hoc sinh'])).toBeNull()
    expect(guessLanguage(['cat', 'dog'])).toBeNull()
    expect(guessLanguage(['garçon', 'the end', 'of', 'the'])).toBeNull()
  })

  it('says nothing without letters to go by', () => {
    expect(guessLanguage([])).toBeNull()
    expect(guessLanguage(['', '  '])).toBeNull()
    expect(guessLanguage(['12', '34', '56', '78'])).toBeNull()
  })
})

describe('suggestLanguage', () => {
  it('offers Japanese and Vietnamese only, and not what is already there', () => {
    expect(suggestLanguage(['Trường học'], 'en-US')).toBe('vi-VN')
    expect(suggestLanguage(['Trường học'], 'vi-VN')).toBeNull()
    expect(suggestLanguage(['the cat', 'the dog', 'the sun', 'the sea'], 'vi-VN')).toBeNull()
  })

  it('leaves characters shared with Chinese to whoever chose Chinese', () => {
    expect(suggestLanguage(['学校', '先生'], 'zh-CN')).toBeNull()
    expect(suggestLanguage(['がっこう'], 'zh-CN')).toBe('ja-JP')
  })
})
