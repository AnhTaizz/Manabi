import { newId } from './id'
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
 * Parse pasted text into terms. Splits on the row delimiter, then on the
 * first occurrence of the term delimiter so definitions may contain it.
 */
export function parseImport(text: string, options: ImportOptions = DEFAULT_IMPORT_OPTIONS): Term[] {
  const rowDelim = rowDelimiter(options)
  const termDelim = termDelimiter(options)
  if (!text.trim()) return []

  const rows =
    rowDelim === '\n\n'
      ? text.split(/\n\s*\n/)
      : text.split(rowDelim === '\n' ? /\r?\n/ : rowDelim)

  const out: Term[] = []
  for (const raw of rows) {
    const row = raw.replace(/\r/g, '').trim()
    if (!row) continue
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

/** Kana or kanji in most terms. Lets the editor pick a Japanese voice by itself. */
export function looksJapanese(terms: readonly Term[]): boolean {
  const hits = terms.filter((term) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(term.term)).length
  return hits > 0 && hits * 2 > terms.length
}

/** Round-trips through `parseImport` with tab/newline defaults. */
export function toImportText(terms: readonly Term[]): string {
  return terms.map((t) => `${t.term}\t${t.definition}`).join('\n')
}
