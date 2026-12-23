import { describe, expect, it } from 'vitest'
import { filterSets, matcher } from './search'
import type { StudySet } from './types'

const set = (title: string, pairs: Array<[string, string]> = []): StudySet => ({
  id: title,
  title,
  description: '',
  terms: pairs.map(([term, definition], i) => ({ id: `${i}`, term, definition, starred: false })),
  termLang: 'ja-JP',
  defLang: 'vi-VN',
  createdAt: 0,
  updatedAt: 0,
})

describe('matcher', () => {
  it('finds accented Vietnamese from an unaccented query', () => {
    expect(matcher('he thong')('Phân tích hệ thống')).toBe(true)
    expect(matcher('ung dung di dong')('Ứng dụng Di động')).toBe(true)
  })

  it('respects accents when the query has them', () => {
    expect(matcher('má')('ma')).toBe(false)
    expect(matcher('má')('Má')).toBe(true)
  })

  it('treats composed and decomposed input as the same text', () => {
    expect(matcher('hệ thống'.normalize('NFD'))('Hệ thống')).toBe(true)
  })

  it('keeps Japanese voicing marks distinct', () => {
    expect(matcher('か')('が')).toBe(false)
    expect(matcher('がっこう')('がっこう')).toBe(true)
    expect(matcher('学校')('学校')).toBe(true)
  })

  it('matches everything when the query is blank', () => {
    expect(matcher('  ')('gì cũng được')).toBe(true)
  })
})

describe('filterSets', () => {
  it('looks in titles, terms and definitions', () => {
    const sets = [set('Tiếng Nhật', [['学校', 'Trường học']]), set('English')]
    expect(filterSets(sets, 'truong').map((s) => s.title)).toEqual(['Tiếng Nhật'])
    expect(filterSets(sets, '学校').map((s) => s.title)).toEqual(['Tiếng Nhật'])
    expect(filterSets(sets, 'english').map((s) => s.title)).toEqual(['English'])
  })
})
