/**
 * RFC-4180 compliant CSV / TSV parser.
 * Handles UTF-8 BOM, CRLF/LF, quoted fields, escaped quotes (""),
 * and embedded newlines inside quoted fields.
 */
export function detectDelimiter(text: string): ',' | '\t' {
  const clean = text.replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  let tabs = 0
  let commas = 0
  let inQuotes = false
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i]
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes) {
      if (ch === '\t') tabs++
      else if (ch === ',') commas++
    }
  }
  return tabs > commas ? '\t' : ','
}

export function parseDelimitedTable(
  rawText: string,
  delimiter?: ',' | '\t',
): { delimiter: ',' | '\t'; rows: string[][] } {
  const text = rawText.replace(/^\uFEFF/, '')
  const sep = delimiter ?? detectDelimiter(text)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let i = 0

  while (i < text.length) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 2
        } else {
          inQuotes = false
          i++
        }
      } else {
        field += ch
        i++
      }
      continue
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true
      i++
      continue
    }
    if (ch === sep) {
      row.push(field)
      field = ''
      i++
      continue
    }
    if (ch === '\r' && text[i + 1] === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      i += 2
      continue
    }
    if (ch === '\n' || ch === '\r') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      i++
      continue
    }
    field += ch
    i++
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  // Drop completely empty trailing lines without dropping rows with content
  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim() !== ''))
  return { delimiter: sep, rows: nonEmpty }
}
