import type { StudySet, Term } from '../../lib/types'
import { readingSide } from '../../lib/reading'
import { t } from '../../i18n/vi'

interface ReadingProps {
  set: Pick<StudySet, 'termLang' | 'defLang'>
  term: Term
}

/** How the word is read, once the answer is out. Nothing for a card without a reading. */
export function Reading({ set, term }: ReadingProps) {
  if (!term.reading) return null
  return (
    <p className="mt-2 text-[15px] text-[var(--oq-text-soft)] wrap-anywhere">
      {t.study.reading} <ReadingText set={set} term={term} />
    </p>
  )
}

/** The reading alone, on a line under its word. */
export function ReadingLine({ set, term }: ReadingProps) {
  if (!term.reading) return null
  return (
    <span className="block text-sm font-normal text-[var(--oq-text-soft)] wrap-anywhere">
      <ReadingText set={set} term={term} />
    </span>
  )
}

function ReadingText({ set, term }: ReadingProps) {
  return <span lang={readingSide(set) === 'term' ? set.termLang : set.defLang}>{term.reading}</span>
}
