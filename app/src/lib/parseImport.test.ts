import { describe, expect, it } from 'vitest'
import { parseImport, tidyPaste, toImportText } from './parseImport'

describe('parseImport', () => {
  it('parses tab-separated rows by default', () => {
    const terms = parseImport('cat\tfeline\ndog\tcanine')
    expect(terms.map((t) => [t.term, t.definition])).toEqual([
      ['cat', 'feline'],
      ['dog', 'canine'],
    ])
  })

  it('splits on the first delimiter only so definitions may contain it', () => {
    const [only] = parseImport('cat,a small, furry animal', {
      termSeparator: 'comma',
      rowSeparator: 'newline',
    })
    expect(only.term).toBe('cat')
    expect(only.definition).toBe('a small, furry animal')
  })

  it('supports custom separators and blank-line rows', () => {
    const terms = parseImport('cat::feline\n\ndog::canine', {
      termSeparator: 'custom',
      customTerm: '::',
      rowSeparator: 'blankline',
    })
    expect(terms).toHaveLength(2)
    expect(terms[1].definition).toBe('canine')
  })

  it('skips empty rows and returns nothing for blank input', () => {
    expect(parseImport('\n\n  \n')).toEqual([])
    expect(parseImport('cat\tfeline\n\n\ndog\tcanine')).toHaveLength(2)
  })

  it('keeps a term with no definition', () => {
    const [only] = parseImport('lonely')
    expect(only.term).toBe('lonely')
    expect(only.definition).toBe('')
  })

  it('round-trips through toImportText', () => {
    const terms = parseImport('cat\tfeline\ndog\tcanine')
    expect(parseImport(toImportText(terms)).map((t) => t.term)).toEqual(['cat', 'dog'])
  })
})

describe('tidyPaste', () => {
  const pairs = (text: string) =>
    parseImport(tidyPaste(text)?.text ?? 'nothing').map((t) => [t.term, t.definition])

  it('reads a Markdown table without its header, rule or surrounding sentences', () => {
    expect(
      pairs(
        'Đây là bảng từ vựng:\n\n| Từ | Nghĩa |\n|---|:---|\n| **学校** | Trường học |\n| 先生 | Giáo viên |\n\nChúc bạn học tốt!',
      ),
    ).toEqual([
      ['学校', 'Trường học'],
      ['先生', 'Giáo viên'],
    ])
  })

  it('drops a number column and keeps the extra ones in the definition', () => {
    expect(
      pairs('| STT | Từ | Loại | Nghĩa |\n| --- | --- | --- | --- |\n| 1 | 学校 | danh từ | Trường học |'),
    ).toEqual([['学校', 'danh từ · Trường học']])
  })

  it('takes a column of kana for the reading, not for a part of the definition', () => {
    const table = '| STT | Từ | Đọc | Nghĩa |\n| --- | --- | --- | --- |\n| 1 | 学校 | がっこう | Trường học |'
    expect(pairs(table)).toEqual([['学校', 'Trường học']])
    expect(parseImport(tidyPaste(table)!.text)[0].reading).toBe('がっこう')
  })

  it('reads numbered and bulleted lists, hyphenated words included', () => {
    expect(
      pairs('Danh sách của bạn:\n1. **well-known** - nổi tiếng\n2. **thorough** - kỹ lưỡng'),
    ).toEqual([
      ['well-known', 'nổi tiếng'],
      ['thorough', 'kỹ lưỡng'],
    ])
    expect(pairs('- 学校 (がっこう): Trường học\n- 先生: Giáo viên')).toEqual([
      ['学校 (がっこう)', 'Trường học'],
      ['先生', 'Giáo viên'],
    ])
  })

  it('has nothing to offer for an ordinary paste or its own output', () => {
    expect(tidyPaste('')).toBeNull()
    expect(tidyPaste('学校\tTrường học\n先生\tGiáo viên')).toBeNull()
    expect(tidyPaste('resilient - kiên cường\nthorough - kỹ lưỡng')).toBeNull()
    expect(tidyPaste('a|b\nc|d')).toBeNull()
    const tidied = tidyPaste('1. a: b\n2. c: d')!
    expect(tidyPaste(tidied.text)).toBeNull()
  })

  it('keeps a card whose number is missing and reports the lines it left out', () => {
    const tidied = tidyPaste(
      'Danh sách của bạn:\n1. 学校 - Trường học\n先生 - Giáo viên\n3. 学生 - Sinh viên\n4. 駅 - Nhà ga\nChúc bạn học tốt!',
    )!
    expect(parseImport(tidied.text).map((t) => t.term)).toEqual(['学校', '先生', '学生', '駅'])
    expect(tidied.dropped).toEqual(['Danh sách của bạn:', 'Chúc bạn học tốt!'])
  })

  it('accepts a short table rule', () => {
    expect(pairs('|Từ|Nghĩa|\n|:-:|-|\n|学校|Trường học|')).toEqual([['学校', 'Trường học']])
  })
})
