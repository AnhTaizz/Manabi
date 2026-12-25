import { describe, expect, it } from 'vitest'
import { toCsv } from './exportSet'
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

const cards = (text: string) =>
  parseImport(text).map((t) => [t.term, t.definition, ...(t.reading ? [t.reading] : [])])
/** What the box holds after "Chuyển thành thẻ"; pressing it again must have nothing to offer. */
const tidy = (text: string) => {
  const tidied = tidyPaste(text)
  if (!tidied) return null
  expect(tidyPaste(tidied.text)).toBeNull()
  return { cards: cards(tidied.text), dropped: tidied.dropped, kind: tidied.kind, romaji: tidied.romaji }
}

describe('CSV', () => {
  it('reads quotes, doubled quotes and a header', () => {
    expect(tidy('term,definition\n"run, running","chạy, đang chạy"\n"say ""hi""",chào\ndog,con chó')).toEqual({
      cards: [
        ['run, running', 'chạy, đang chạy'],
        ['say "hi"', 'chào'],
        ['dog', 'con chó'],
      ],
      dropped: ['term,definition'],
      kind: 'csv',
      romaji: false,
    })
  })

  it('reads the semicolons Excel writes in Vietnamese', () => {
    expect(tidy('Từ;Nghĩa\ndog;con chó, cún\ncat;con mèo')?.cards).toEqual([
      ['dog', 'con chó, cún'],
      ['cat', 'con mèo'],
    ])
    expect(tidy('dog;con chó, cún\ncat;con mèo')?.cards).toEqual([
      ['dog', 'con chó, cún'],
      ['cat', 'con mèo'],
    ])
  })

  it('keeps line breaks inside a cell', () => {
    const wanted = [
      ['a', 'dòng 1\ndòng 2'],
      ['b "x"', 'c'],
    ]
    expect(tidy('"a","dòng 1\r\ndòng 2"\r\n"b ""x""","c"')?.cards).toEqual(wanted)
    // The same cells copied straight out of a spreadsheet need no button at all.
    const copied = 'a\t"dòng 1\ndòng 2"\n"b ""x"""\tc'
    expect(tidyPaste(copied)).toBeNull()
    expect(cards(copied)).toEqual(wanted)
  })

  it('finds the columns by name, whichever order they are in', () => {
    expect(tidy('STT,Nghĩa,Từ vựng,Cách đọc,Ghi chú\n1,Trường học,学校,がっこう,N5\n2,Nhà ga,駅,えき,')?.cards).toEqual([
      ['学校', 'Trường học · N5', 'がっこう'],
      ['駅', 'Nhà ga', 'えき'],
    ])
    // Not recognisable as a reading once it is back in the box, so it stays visible in the meaning.
    expect(tidy('word,meaning,pronunciation\nschool,trường học,xờ-kun\ndog,con chó,đoóc')?.cards).toEqual([
      ['school', 'xờ-kun · trường học'],
      ['dog', 'đoóc · con chó'],
    ])
  })

  it('reads back the file this app exports', () => {
    const terms = [
      { id: '1', term: '学校', definition: 'trường, lớp', reading: 'がっこう', starred: true },
      { id: '2', term: 'say "hi"', definition: 'dòng 1\ndòng 2', starred: false },
    ]
    expect(tidy(toCsv({ terms } as never))?.cards).toEqual([
      ['学校', 'trường, lớp', 'がっこう'],
      ['say "hi"', 'dòng 1\ndòng 2'],
    ])
  })

  it('takes three columns without quotes only when one is a reading', () => {
    expect(tidy('学校,がっこう,trường học\n駅,えき,nhà ga')?.cards).toEqual([
      ['学校', 'trường học', 'がっこう'],
      ['駅', 'nhà ga', 'えき'],
    ])
    expect(tidyPaste('dog,con chó,cún\ncat,con mèo,miu')).toBeNull()
  })

  it('stays out of the way of what worked before', () => {
    for (const text of [
      'cat,a small, furry animal\ndog,a loyal animal',
      'hello\tHe said "hi", then left\nbye\t"Bye," she said',
      '"Resilient" nghĩa là gì?\tkiên cường\n"Thorough"\tkỹ lưỡng',
      'dog, chó; cún\ncat, mèo; miu',
      'a;b',
      'constructor,toString\nx,y',
      '"chưa đóng, ngoặc\ndog,con chó',
    ]) {
      expect(tidyPaste(text), text).toBeNull()
    }
    expect(cards('"Resilient"\tkiên cường')).toEqual([['"Resilient"', 'kiên cường']])
  })
})

describe('a code block', () => {
  it('takes what is inside and reports what is around it', () => {
    expect(tidy('Đây là danh sách:\n```tsv\ndog\tcon chó\ncat\tcon mèo\n```\nChúc bạn học tốt!')).toEqual({
      cards: [
        ['dog', 'con chó'],
        ['cat', 'con mèo'],
      ],
      dropped: ['Đây là danh sách:', 'Chúc bạn học tốt!'],
      kind: 'fence',
      romaji: false,
    })
  })

  it('splits what is inside by its own separator', () => {
    const wanted = [
      ['dog', 'con chó'],
      ['cat', 'con mèo'],
    ]
    expect(tidy('```csv\ndog,con chó\ncat,con mèo\n```')?.cards).toEqual(wanted)
    expect(tidy('```\nterm,definition\ndog,con chó\ncat,con mèo\n```')).toMatchObject({
      cards: wanted,
      dropped: ['term,definition'],
      kind: 'csv',
    })
    expect(tidy('```\n1. dog - con chó\n2. cat - con mèo\n```')?.cards).toEqual(wanted)
  })

  it('joins several blocks and copes with one that is never closed', () => {
    expect(tidy('```\na\t1\n```\nTiếp:\n```\nb\t2')).toMatchObject({
      cards: [
        ['a', '1'],
        ['b', '2'],
      ],
      dropped: ['Tiếp:'],
    })
    expect(tidyPaste('```\n```')).toBeNull()
  })
})

describe('romaji', () => {
  it('is the reading when there are no kana', () => {
    expect(cards('学校\tgakkou\ttrường học\n先生\tsensei\tgiáo viên\n東京\tTōkyō\tthủ đô')).toEqual([
      ['学校', 'trường học', 'gakkou'],
      ['先生', 'giáo viên', 'sensei'],
      ['東京', 'thủ đô', 'Tōkyō'],
    ])
    expect(cards('学校\ttrường học\tgakkou\n駅\tnhà ga\teki')).toEqual([
      ['学校', 'trường học', 'gakkou'],
      ['駅', 'nhà ga', 'eki'],
    ])
  })

  it('gives way to kana, and says so', () => {
    const wanted = [
      ['学校', 'trường học', 'がっこう'],
      ['先生', 'giáo viên', 'せんせい'],
    ]
    expect(tidy('学校\tがっこう\tgakkou\ttrường học\n先生\tせんせい\tsensei\tgiáo viên')).toEqual({
      cards: wanted,
      dropped: [],
      kind: 'romaji',
      romaji: true,
    })
    const table = '| Từ | Romaji | Kana | Nghĩa |\n|---|---|---|---|\n| 学校 | gakkou | がっこう | trường học |\n| 先生 | sensei | せんせい | giáo viên |'
    expect(tidy(table)).toMatchObject({ cards: wanted, romaji: true, kind: 'list' })
  })

  it('is not guessed for other languages, or when both columns could be it', () => {
    expect(cards('potato\tkhoai\tbanana\ntomato\tcà\tkimono')[0]).toEqual(['potato', 'khoai\tbanana'])
    expect(cards('茶\tcha\tba\n母\thaha\tma')[0]).toEqual(['茶', 'cha\tba'])
    expect(cards('学校\tto\tn. động vật')).toEqual([['学校', 'to\tn. động vật']])
    expect(cards('川\t\tto\n山\t\tba')).toEqual([['川', 'to'], ['山', 'ba']])
    expect(cards('学校\tdanh từ\ttrường học')[0]).toEqual(['学校', 'danh từ\ttrường học'])
  })
})
