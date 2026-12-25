/**
 * RFC-4180 CSV / TSV parser.
 * Handles UTF-8 BOM, CRLF/LF/CR, quoted fields, escaped quotes (""),
 * and embedded newlines inside quoted fields.
 */
export type Delimiter = ',' | ';' | '\t'

/** Reads the header row. Excel writes ";" where the comma is the decimal mark, as in Vietnam. */
export function detectDelimiter(text: string): Delimiter {
  const clean = text.replace(/^\uFEFF/, '').trimStart()
  const firstLine = clean.split(/\r\n|\n|\r/, 1)[0] ?? ''
  const counts = { ',': 0, ';': 0, '\t': 0 }
  let inQuotes = false
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes && (ch === ',' || ch === ';' || ch === '\t')) counts[ch]++
  }
  if (counts['\t'] > counts[','] && counts['\t'] > counts[';']) return '\t'
  return counts[';'] > counts[','] ? ';' : ','
}

export interface DelimitedTable {
  delimiter: Delimiter
  /** Rows with something in them. */
  rows: string[][]
  /** The line in the file each of `rows` starts on, counted from 1. */
  lines: number[]
  /** Lines with a quote that is never closed, or closed in the middle of a cell. */
  badQuoteLines: number[]
}

export function parseDelimitedTable(rawText: string, delimiter?: Delimiter): DelimitedTable {
  const text = rawText.replace(/^\uFEFF/, '')
  const sep = delimiter ?? detectDelimiter(text)
  const rows: string[][] = []
  const lines: number[] = []
  const badQuoteLines: number[] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let inQuotes = false
  let line = 1
  let rowLine = 1
  let quoteLine = 1
  let i = 0

  const endField = () => {
    row.push(field)
    field = ''
    quoted = false
  }
  const endRow = () => {
    endField()
    if (row.some((cell) => cell.trim() !== '')) {
      rows.push(row)
      lines.push(rowLine)
    }
    row = []
  }

  while (i < text.length) {
    const ch = text[i]
    const crlf = ch === '\r' && text[i + 1] === '\n'
    const newline = ch === '\n' || ch === '\r'

    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"'
        i += 2
        continue
      }
      if (ch === '"') {
        inQuotes = false
        i++
        const after = text[i]
        if (after !== undefined && after !== sep && after !== '\n' && after !== '\r') {
          // Not a quoted cell after all. "Resilient" nghĩa là gì? keeps its
          // quotes; if a separator or a line was swallowed on the way, the
          // file is damaged and guessing would shift or lose questions.
          if (/[\r\n]/.test(field) || field.includes(sep)) badQuoteLines.push(quoteLine)
          field = `"${field}"`
        }
        continue
      }
      if (newline) line++
      field += crlf ? '\r\n' : ch
      i += crlf ? 2 : 1
      continue
    }

    if (ch === '"' && field === '' && !quoted) {
      inQuotes = true
      quoted = true
      quoteLine = line
      i++
    } else if (ch === sep) {
      endField()
      i++
    } else if (newline) {
      endRow()
      line++
      rowLine = line
      i += crlf ? 2 : 1
    } else {
      field += ch
      i++
    }
  }

  if (inQuotes) badQuoteLines.push(quoteLine)
  if (field !== '' || row.length > 0) endRow()

  return { delimiter: sep, rows, lines, badQuoteLines }
}
