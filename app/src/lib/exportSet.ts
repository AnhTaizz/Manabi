import { withReading } from './reading'
import { fold } from './search'
import type { StudySet, Term } from './types'

export interface SetExport {
  format: 'openquiz-set'
  version: 1
  title: string
  description: string
  termLang: string
  defLang: string
  terms: Array<Pick<Term, 'term' | 'definition' | 'reading' | 'starred'>>
}

export function toExport(set: StudySet): SetExport {
  return {
    format: 'openquiz-set',
    version: 1,
    title: set.title,
    description: set.description,
    termLang: set.termLang,
    defLang: set.defLang,
    terms: set.terms.map((t) =>
      withReading({
        term: t.term,
        definition: t.definition,
        reading: t.reading,
        starred: t.starred,
      }),
    ),
  }
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

export function toCsv(set: StudySet): string {
  // The extra column only where it says something, last so the others stay put.
  const readings = set.terms.some((t) => t.reading)
  const rows = [['term', 'definition', 'starred', ...(readings ? ['reading'] : [])].join(',')]
  for (const t of set.terms) {
    const cells = [csvCell(t.term), csvCell(t.definition), String(t.starred)]
    if (readings) cells.push(csvCell(t.reading ?? ''))
    rows.push(cells.join(','))
  }
  return rows.join('\n')
}

export function download(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function slugify(value: string): string {
  return (
    fold(value)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'bo-the'
  )
}
