import { describe, expect, it } from 'vitest'
import { parseDelimitedTable } from './csv'

describe('parseDelimitedTable', () => {
  it('handles UTF-8 BOM, CRLF, quoted commas, escaped quotes and multiline cells', () => {
    const input =
      '\uFEFFid,prompt,explanation\r\n' +
      'q1,"Câu hỏi có dấu phẩy, và ""ngoặc kép""","Dòng 1\r\nDòng 2"\r\n' +
      'q2,Đơn giản,OK\n'

    const { delimiter, rows } = parseDelimitedTable(input)
    expect(delimiter).toBe(',')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toEqual([
      'q1',
      'Câu hỏi có dấu phẩy, và "ngoặc kép"',
      'Dòng 1\r\nDòng 2',
    ])
    expect(rows[2]).toEqual(['q2', 'Đơn giản', 'OK'])
  })

  it('auto-detects TSV delimiter', () => {
    const { delimiter, rows } = parseDelimitedTable('id\tprompt\nq1\t学校とは？')
    expect(delimiter).toBe('\t')
    expect(rows[1]).toEqual(['q1', '学校とは？'])
  })
})
