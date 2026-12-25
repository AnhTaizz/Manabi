import { detectDelimiter, parseDelimitedTable, type Delimiter } from './csv'
import { newId } from './id'
import { readingColumn, romajiColumn, withReading } from './reading'
import { fold } from './search'
import type { Term } from './types'

export type TermSeparator = 'tab' | 'comma' | 'dash' | 'custom'
export type RowSeparator = 'newline' | 'semicolon' | 'blankline' | 'custom'

export interface ImportOptions {
  termSeparator: TermSeparator
  rowSeparator: RowSeparator
  customTerm?: string
  customRow?: string
}

export const DEFAULT_IMPORT_OPTIONS: ImportOptions = {
  termSeparator: 'tab',
  rowSeparator: 'newline',
}

function termDelimiter(o: ImportOptions): string {
  switch (o.termSeparator) {
    case 'tab':
      return '\t'
    case 'comma':
      return ','
    case 'dash':
      return '-'
    case 'custom':
      return o.customTerm || '\t'
  }
}

function rowDelimiter(o: ImportOptions): string {
  switch (o.rowSeparator) {
    case 'newline':
      return '\n'
    case 'semicolon':
      return ';'
    case 'blankline':
      return '\n\n'
    case 'custom':
      return o.customRow || '\n'
  }
}

/**
 * Rows of a table copied from a spreadsheet with a line break inside a cell,
 * which it then puts in quotes. Null for anything else: quotes in an ordinary
 * paste belong to the words.
 */
function multilineCells(text: string): string[][] | null {
  if (!/(^|\t|\n)"/.test(text)) return null
  const { rows, badQuoteLines } = parseDelimitedTable(text, '\t')
  if (badQuoteLines.length > 0 || !rows.some((row) => row.some((cell) => /\n/.test(cell)))) return null
  return rows.map((row) => row.map((cell) => cell.replace(/\r/g, '').trim()))
}

/**
 * Parse pasted text into terms. Splits on the row delimiter, then on the
 * first occurrence of the term delimiter so definitions may contain it. Three
 * columns copied from a table are a card with its reading, if one looks like it.
 */
export function parseImport(text: string, options: ImportOptions = DEFAULT_IMPORT_OPTIONS): Term[] {
  const rowDelim = rowDelimiter(options)
  const termDelim = termDelimiter(options)
  if (!text.trim()) return []

  const rows =
    rowDelim === '\n\n'
      ? text.split(/\n\s*\n/)
      : text.split(rowDelim === '\n' ? /\r?\n/ : rowDelim)

  const lines = rows.map((raw) => raw.replace(/\r/g, '').trim()).filter(Boolean)
  const table = termDelim === '\t' && rowDelim === '\n' ? multilineCells(text) : null
  const column = termDelim === '\t' ? readingColumn(table ?? lines.map((row) => row.split('\t'))) : null

  const out: Term[] = []
  for (const row of table ? table.map((cells) => cells.join('\t')) : lines) {
    const cells = row.split('\t').map((cell) => cell.trim())
    if (column && cells.length === 3) {
      const card = { term: cells[0], definition: cells[3 - column], reading: cells[column] }
      out.push({ id: newId(), ...withReading(card), starred: false })
      continue
    }
    const at = row.indexOf(termDelim)
    const term = (at === -1 ? row : row.slice(0, at)).trim()
    const definition = (at === -1 ? '' : row.slice(at + termDelim.length)).trim()
    if (!term && !definition) continue
    out.push({ id: newId(), term, definition, starred: false })
  }
  return out
}

export interface SeparatorSuggestion {
  name: string
  options: Pick<ImportOptions, 'termSeparator' | 'customTerm'>
}

/** Spaced dashes come before the bare one so "well-known - nổi tiếng" splits right. */
const CANDIDATES: Array<{ text: string } & SeparatorSuggestion> = [
  { text: '\t', name: 'dấu tab', options: { termSeparator: 'tab' } },
  { text: '|', name: 'dấu |', options: { termSeparator: 'custom', customTerm: '|' } },
  ...[' - ', ' – ', ' — '].map((text) => ({
    text,
    name: 'dấu gạch ngang',
    options: { termSeparator: 'custom' as const, customTerm: text },
  })),
  ...[':', '：', '='].map((text) => ({
    text,
    name: `dấu ${text}`,
    options: { termSeparator: 'custom' as const, customTerm: text },
  })),
  { text: '-', name: 'dấu gạch ngang', options: { termSeparator: 'dash' } },
  { text: ',', name: 'dấu phẩy', options: { termSeparator: 'comma' } },
]

/**
 * When most rows came out without a definition, the separator is probably
 * wrong. Offers the first one nearly every row actually contains.
 */
export function suggestSeparator(terms: readonly Term[]): SeparatorSuggestion | null {
  const missing = terms.filter((term) => !term.definition).length
  if (terms.length === 0 || missing * 2 <= terms.length) return null
  const found = CANDIDATES.find(
    ({ text }) =>
      terms.filter((term) => term.term.indexOf(text) > 0).length >= terms.length * 0.8,
  )
  return found ? { name: found.name, options: found.options } : null
}

/** Rows as `parseImport` reads them, quoted like a spreadsheet does if a cell has several lines. */
function toRows(rows: string[][]): string {
  const cells = rows.map((row) => row.map((cell) => cell.replace(/\r/g, '').replace(/\t/g, ' ').trim()))
  const quote = cells.some((row) => row.some((cell) => cell.includes('\n')))
  const written = (cell: string) =>
    quote && /["\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell
  return cells.map((row) => row.map(written).join('\t')).join('\n')
}

/** Column names as people and this app's own export write them, without accents. */
const COLUMN_NAMES = new Map(
  (
    [
      ['term', 'term, word, vocabulary, front, tu, tu vung, thuat ngu, mat truoc, kanji, 単語, 言葉'],
      ['definition', 'definition, meaning, translation, back, nghia, y nghia, dinh nghia, mat sau, 意味'],
      ['reading', 'reading, pronunciation, ipa, kana, hiragana, furigana, cach doc, phien am, 読み方, よみかた'],
      ['skip', 'starred, stt, no, no., #, romaji'],
    ] as const
  ).flatMap(([kind, names]) => names.split(', ').map((name) => [name, kind] as const)),
)

/** Where each part of a card is, if the first row names the columns. */
function namedColumns(header: string[]) {
  const kinds = header.map((cell) => COLUMN_NAMES.get(fold(cell.trim())))
  const [term, definition, reading] = (['term', 'definition', 'reading'] as const).map((kind) =>
    kinds.indexOf(kind),
  )
  return term === -1 || definition === -1 ? null : { term, definition, reading, kinds }
}

/** Term, definition and maybe reading from the cells of a row, whichever order they came in. */
function toCards(rows: string[][]): { rows: string[][]; romaji: boolean } {
  const romaji = romajiColumn(rows)
  const cards =
    romaji === null
      ? rows
      : rows.map((row) => (row.length === 4 ? row.filter((_, i) => i !== romaji) : row))
  const column = readingColumn(cards)
  return {
    romaji: romaji !== null,
    rows: cards.map((row) => {
      if (column && row.length === 3) return [row[0], row[3 - column], row[column]]
      const [term = '', ...rest] = row
      return [term, rest.filter(Boolean).join(' · ')]
    }),
  }
}

/**
 * Comma or semicolon separated values. A plain "dog, con chó" is not one: the
 * separator buttons already deal with it, and the meaning may hold more commas.
 */
function csvRows(text: string): { rows: string[][]; dropped: string[]; romaji: boolean } | null {
  const first = detectDelimiter(text)
  const delimiters: Delimiter[] = first === ',' ? [',', ';'] : [';', ',']
  for (const delimiter of first === '\t' ? [] : delimiters) {
    const { rows, badQuoteLines } = parseDelimitedTable(text, delimiter)
    const width = rows[0]?.length ?? 0
    const names = width > 1 ? namedColumns(rows[0]) : null
    const cards = names ? rows.slice(1) : rows
    const even = cards.filter((row) => row.length === width).length >= cards.length * 0.8
    if (width < 2 || !even || cards.length === 0 || badQuoteLines.length > 0) continue

    const quoted = new RegExp(`(^|[\\n${delimiter}])"`).test(text)
    const columns = width === 3 && cards.length > 1 && readingColumn(cards) !== null
    const semicolons =
      delimiter === ';' && rows.length > 1 && rows.every((row) => row.length === width && !row[0].includes(','))
    if (!names && !quoted && !columns && !semicolons) continue

    // A comma somebody forgot to quote belongs to the last cell.
    const whole = cards.map((row) =>
      row.length > width
        ? [...row.slice(0, width - 1), row.slice(width - 1).join(delimiter)]
        : row,
    )
    if (!names) return { ...toCards(whole), dropped: [] }

    const { term, definition, reading, kinds } = names
    const extra = kinds.flatMap((kind, i) => (kind ? [] : [i]))
    const cell = (row: string[], i: number) => row[i]?.trim() ?? ''
    const meaning = (row: string[], columns: number[]) =>
      columns.map((i) => cell(row, i)).filter(Boolean).join(' · ')
    const read = whole.map((row) => [
      cell(row, term),
      meaning(row, [definition, ...extra]),
      ...(cell(row, reading) ? [cell(row, reading)] : []),
    ])
    // Rows go back into the box as text, so a reading has to look like one there.
    const kept = reading === -1 || readingColumn(read) === 2
    return {
      rows: kept ? read : whole.map((row) => [cell(row, term), meaning(row, [reading, definition, ...extra])]),
      dropped: [rows[0].join(delimiter)],
      romaji: false,
    }
  }
  return null
}

const FENCE = /^\s*```/

/** The lines inside code blocks, where a chat assistant puts the list itself, and those around them. */
function splitFences(text: string): { inside: string; outside: string[] } | null {
  const inside: string[] = []
  const outside: string[] = []
  let fenced = false
  let found = false
  for (const line of text.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      fenced = !fenced
      found = true
    } else if (fenced) inside.push(line)
    else if (line.trim()) outside.push(line.trim())
  }
  return found && inside.some((line) => line.trim()) ? { inside: inside.join('\n'), outside } : null
}
const LIST_MARK = /^(?:\d+[.)]|[-*•–+])\s+/
const TABLE_RULE = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/

/** Emphasis marks around words. Single asterisks are left alone, they can be content. */
const plain = (text: string) => text.replace(/\*\*|__|`/g, '').trim()

function tableRows(lines: string[]): { rows: string[][]; romaji: boolean } {
  const rows: string[][] = []
  lines.forEach((line, i) => {
    // The line above the rule is the header, everything after it is data.
    if (!line.includes('|') || TABLE_RULE.test(line) || TABLE_RULE.test(lines[i + 1] ?? '')) return
    rows.push(line.replace(/^\||\|$/g, '').split('|').map(plain))
  })
  const numbered = rows.length > 0 && rows.every((row) => row.length > 2 && /^\d+[.)]?$/.test(row[0]))
  const cards = numbered ? rows.map((row) => row.slice(1)) : rows
  return toCards(cards)
}

export interface Tidied {
  text: string
  /** Lines that did not become a card. */
  dropped: string[]
  /** A romaji column was left out, as the cards have kana. */
  romaji: boolean
  /** What the paste was taken for. */
  kind: 'list' | 'csv' | 'fence' | 'romaji'
}

/**
 * Rewrites what a chat assistant tends to answer with, a Markdown table or a
 * numbered or bulleted list with a sentence around it, as tab-separated rows.
 * Lines left out come back too, so nothing the user pasted vanishes silently.
 * CSV, a code block and a table with a romaji column are rewritten the same way.
 * Null when the text is none of these, so it is never offered for a plain paste.
 */
export function tidyPaste(text: string): Tidied | null {
  const fence = splitFences(text)
  if (fence) {
    const inner = tidyPaste(fence.inside)
    if (inner) return { ...inner, dropped: [...fence.outside, ...inner.dropped] }
    const plainRows = fence.inside.replace(/^\s*\n|\s+$/g, '')
    const cards = parseImport(plainRows)
    const separator = suggestSeparator(cards)
    const fenced = { dropped: fence.outside, romaji: false, kind: 'fence' } as const
    if (separator) {
      const split = parseImport(plainRows, { ...DEFAULT_IMPORT_OPTIONS, ...separator.options })
      return { ...fenced, text: toRows(split.map((card) => [card.term, card.definition])) }
    }
    if (cards.filter((card) => card.definition).length >= cards.length * 0.8) {
      return { ...fenced, text: plainRows }
    }
  }

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !FENCE.test(line))

  if (lines.some((line) => line.includes('|') && TABLE_RULE.test(line))) {
    const { rows, romaji } = tableRows(lines)
    if (rows.length === 0) return null
    const dropped = lines.filter((line) => !line.includes('|'))
    return { text: toRows(rows), dropped, romaji, kind: 'list' }
  }

  const items = lines.filter((line) => LIST_MARK.test(line) || line.startsWith('**'))
  if (items.length < 2 || items.length * 2 < lines.length) {
    const csv = csvRows(text)
    if (csv) return { ...csv, text: toRows(csv.rows), kind: 'csv' }
    const cells = lines.map((line) => line.split('\t').map((cell) => cell.trim()))
    if (romajiColumn(cells) === null) return null
    return { text: toRows(toCards(cells).rows), dropped: [], romaji: true, kind: 'romaji' }
  }
  const clean = (line: string) => plain(line.replace(LIST_MARK, ''))
  const rows = items.map(clean)
  const split = CANDIDATES.find(
    ({ text: mark }) => rows.filter((row) => row.indexOf(mark) > 0).length >= rows.length * 0.8,
  )?.text
  if (!split) return null

  const kept: string[] = []
  const dropped: string[] = []
  for (const line of lines) {
    const row = clean(line)
    const at = row.indexOf(split)
    const definition = at > 0 ? row.slice(at + split.length).trim() : ''
    if (definition) kept.push(`${row.slice(0, at).trim()}\t${definition}`)
    // An item without a definition is still a card, to be completed by hand.
    else if (items.includes(line)) kept.push(row)
    else dropped.push(line)
  }
  return { text: kept.join('\n'), dropped, romaji: false, kind: 'list' }
}

/** Round-trips through `parseImport` with tab/newline defaults. */
export function toImportText(terms: readonly Term[]): string {
  return terms.map((t) => [t.term, t.definition, ...(t.reading ? [t.reading] : [])].join('\t')).join('\n')
}
