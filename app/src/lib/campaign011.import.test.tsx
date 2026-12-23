import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { decodeText, parseQuestionBankInput } from './questionImport'
import { hasPositionalOptionReference } from './questionSchema'
import { splitMathSegments } from './mathSegments'
import { MathText } from '../components/MathText'

describe('IMP-01 & IMP-02: CSV/TSV/JSON structural integrity & answer alignment', () => {
  it('IMP-01: blank middle option keeps letter C aligned to column C ("three", never "four")', () => {
    const csv = 'prompt,option_a,option_b,option_c,option_d,correct\nQ?,one,,three,four,C\n'
    const r = parseQuestionBankInput(csv)
    expect(r.errors).toEqual([])
    expect(r.questions).toHaveLength(1)
    const q = r.questions[0]
    const correctContents = q.correctOptionIds.map(
      (id) => q.options.find((o) => o.id === id)?.content,
    )
    expect(correctContents).toEqual(['three'])
  })

  it('handles out-of-order option columns without shifting answers', () => {
    const csv = 'prompt,option_b,option_a,correct\nP?,second,first,A\n'
    const r = parseQuestionBankInput(csv)
    expect(r.errors).toEqual([])
    const q = r.questions[0]
    const ans = q.options.find((o) => o.id === q.correctOptionIds[0])?.content
    expect(ans).toBe('first')
  })

  it('maps 1-based numbered option columns (option_1..4, correct=1 -> first option)', () => {
    const csv = 'prompt,option_1,option_2,option_3,option_4,correct\nP?,one,two,three,four,1\n'
    const r = parseQuestionBankInput(csv)
    expect(r.errors).toEqual([])
    const q = r.questions[0]
    expect(q.options.find((o) => o.id === q.correctOptionIds[0])?.content).toBe('one')
  })

  it('rejects unquoted comma overflow and unclosed quotes instead of silently swallowing rows', () => {
    const extraCells = 'prompt,option_a,option_b,correct\nKq?,1,5,2,B\n'
    expect(parseQuestionBankInput(extraCells).errors.length).toBeGreaterThan(0)

    const unclosed = 'prompt,option_a,option_b,correct,explanation\nP1,a,b,A,"unclosed\nP2,a,b,B,ok\n'
    expect(parseQuestionBankInput(unclosed).errors.length).toBeGreaterThan(0)
  })

  it('supports UTF-8 BOM, CRLF, semicolon CSV, TSV, Vietnamese diacritic headers and Unicode', () => {
    const semi = '\uFEFFcâu hỏi;option_a;option_b;đáp án\r\nThủ đô?;Hà Nội;Huế;A\r\n'
    const rSemi = parseQuestionBankInput(semi)
    expect(rSemi.errors).toEqual([])
    expect(rSemi.questions[0].options[0].content).toBe('Hà Nội')
    expect(rSemi.questions[0].correctOptionIds).toEqual(['opt-0'])

    const tsv = 'prompt\toption_a\toption_b\tcorrect\n日本語?\tはい\tいいえ\tA\n'
    const rTsv = parseQuestionBankInput(tsv)
    expect(rTsv.detectedFormat).toBe('tsv')
    expect(rTsv.errors).toEqual([])
    expect(rTsv.questions[0].options[0].content).toBe('はい')
  })

  it('decodeText rejects non-UTF-8 Windows-1252 bytes instead of producing mojibake', () => {
    // 0xE0 0xE9 are invalid lone Latin-1 bytes in UTF-8
    const bad = new Uint8Array([0x54, 0x68, 0xe0, 0x6e, 0x68]).buffer
    expect(decodeText(bad)).toBeNull()
    const good = new TextEncoder().encode('Thành phố').buffer
    expect(decodeText(good)).toBe('Thành phố')
  })

  it('rejects unsupported JSON schemaVersion and single_choice with multiple answers', () => {
    const v2 = JSON.stringify({
      schemaVersion: 2,
      questions: [{ id: 'q1', prompt: 'P', options: ['a', 'b'], correctOptionIds: ['opt-0'] }],
    })
    expect(parseQuestionBankInput(v2).errors.length).toBeGreaterThan(0)

    const multiOnSingle = JSON.stringify({
      schemaVersion: 1,
      questions: [
        {
          id: 'q1',
          type: 'single_choice',
          prompt: 'P',
          options: [
            { id: 'opt-0', content: 'a' },
            { id: 'opt-1', content: 'b' },
          ],
          correctOptionIds: ['opt-0', 'opt-1'],
        },
      ],
    })
    expect(parseQuestionBankInput(multiOnSingle).errors.length).toBeGreaterThan(0)
  })
})

describe('IMP-05: positional option lock detection', () => {
  it.each([
    'Cả A và B',
    'A và C',
    'Đáp án A và C',
    'Cả hai đều đúng',
    'Cả 3 đều sai',
    'Tất cả các đáp án trên',
    'Không đáp án nào đúng',
    'All of the above',
    'None of the above',
    'Chỉ A và B',
    '以上すべて',
  ])('locks positional phrase: %s', (phrase) => {
    expect(
      hasPositionalOptionReference([
        { id: 'opt-0', content: 'X' },
        { id: 'opt-1', content: phrase },
      ]),
    ).toBe(true)
  })

  it('does not false-positive on normal academic text', () => {
    expect(
      hasPositionalOptionReference([
        { id: 'opt-0', content: 'HTTP/2' },
        { id: 'opt-1', content: 'TCP/IP' },
      ]),
    ).toBe(false)
  })
})

describe('C01-10: MathText & splitMathSegments safety and performance', () => {
  it('parses math starting with digits while keeping currency literal', () => {
    expect(splitMathSegments('$2 \\times 3$')).toEqual([{ kind: 'inline', value: '2 \\times 3' }])
    expect(splitMathSegments('$1 - \\alpha$')).toEqual([{ kind: 'inline', value: '1 - \\alpha' }])
    expect(splitMathSegments('Tính $3 + 4$ và $x$')).toEqual([
      { kind: 'text', value: 'Tính ' },
      { kind: 'inline', value: '3 + 4' },
      { kind: 'text', value: ' và ' },
      { kind: 'inline', value: 'x' },
    ])
    expect(splitMathSegments('Giá $5 và $10')).toEqual([{ kind: 'text', value: 'Giá $5 và $10' }])
    expect(splitMathSegments('từ $5-$10')).toEqual([{ kind: 'text', value: 'từ $5-$10' }])
    expect(splitMathSegments('Giá 5$, bán 10$ và $x$')).toEqual([
      { kind: 'text', value: 'Giá 5$, bán 10$ và ' },
      { kind: 'inline', value: 'x' },
    ])
  })

  it('runs in linear time on 30,000 unbalanced dollar signs', () => {
    const start = performance.now()
    const segs = splitMathSegments('$a '.repeat(30_000))
    const elapsed = performance.now() - start
    expect(segs.length).toBeGreaterThan(0)
    expect(elapsed).toBeLessThan(300)
  })

  it('blocks KaTeX XSS injection (trust: false) and bounds huge \\rule', () => {
    const { container } = render(
      <MathText text={'$\\href{javascript:alert(1)}{click}$ $\\rule{9999em}{9999em}$'} />,
    )
    expect(container.querySelector('a,script,img,[onerror]')).toBeNull()
    const rule = container.querySelector('.katex-rule') as HTMLElement | null
    expect(rule?.style.borderRightWidth).toBe('15em')
  })
})
