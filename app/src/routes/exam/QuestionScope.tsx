import { useMemo, useState, type ReactNode } from 'react'
import { NumberInput, Select } from '../../components/ui/Input'
import { matchQuestions, type ExamScope, type QuestionFilter, type QuestionStatusFilter } from '../../lib/examEngine'
import type { Question, QuestionId, QuestionProgress } from '../../lib/questionSchema'
import { t } from '../../i18n/vi'

/** Which questions a new session takes, chosen the same way for practice and exams. */
export function useQuestionScope(
  questions: readonly Question[],
  progress: ReadonlyMap<QuestionId, QuestionProgress>,
) {
  const [scope, setScope] = useState<ExamScope>('all')
  const [status, setStatus] = useState<QuestionStatusFilter>('all')
  const [rangeStart, setRangeStart] = useState(1)
  const [rangeEnd, setRangeEnd] = useState<number | null>(null)
  /** Null until one is picked; an empty name stands for questions without a chapter. */
  const [chapter, setChapter] = useState<string | null>(null)

  const chapters = useMemo(() => [...new Set(questions.map((q) => q.chapter ?? ''))], [questions])
  const lastIndex = rangeEnd ?? questions.length
  const filter = useMemo<QuestionFilter>(
    () => ({ scope, status, rangeStart, rangeEnd: lastIndex, chapter: chapter ?? '' }),
    [scope, status, rangeStart, lastIndex, chapter],
  )
  const match = useMemo(() => matchQuestions(questions, progress, filter), [questions, progress, filter])

  return {
    filter,
    needsChapter: scope === 'chapter' && chapter === null,
    fields: (idPrefix: string): ReactNode => (
      <>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idPrefix}-scope`} className="mb-1.5 block text-sm font-semibold">
              {t.exam.scope}
            </label>
            <Select
              id={`${idPrefix}-scope`}
              value={scope}
              onChange={(e) => setScope(e.target.value as ExamScope)}
            >
              <option value="all">
                {t.exam.scopeAll} ({questions.length})
              </option>
              <option value="range">{t.exam.scopeRange}</option>
              {chapters.some(Boolean) && <option value="chapter">{t.exam.scopeChapter}</option>}
            </Select>
          </div>
          <div>
            <label htmlFor={`${idPrefix}-status`} className="mb-1.5 block text-sm font-semibold">
              {t.exam.status}
            </label>
            <Select
              id={`${idPrefix}-status`}
              value={status}
              onChange={(e) => setStatus(e.target.value as QuestionStatusFilter)}
            >
              <option value="all">{t.exam.statusAll}</option>
              <option value="unseen">{t.exam.statusUnseen}</option>
              <option value="due">{t.exam.statusDue}</option>
              <option value="review">{t.exam.statusReview}</option>
              <option value="flagged">{t.exam.statusFlagged}</option>
            </Select>
          </div>
        </div>

        {scope === 'range' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-range-start`} className="mb-1 block text-xs font-semibold">
                {t.exam.rangeFrom}
              </label>
              <NumberInput
                id={`${idPrefix}-range-start`}
                min={1}
                max={questions.length}
                value={rangeStart}
                emptyValue={1}
                onValueChange={setRangeStart}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-range-end`} className="mb-1 block text-xs font-semibold">
                {t.exam.rangeTo}
              </label>
              <NumberInput
                id={`${idPrefix}-range-end`}
                min={1}
                max={questions.length}
                value={lastIndex}
                emptyValue={questions.length}
                onValueChange={setRangeEnd}
              />
            </div>
          </div>
        )}

        {scope === 'chapter' && (
          <div>
            <label htmlFor={`${idPrefix}-chapter`} className="mb-1 block text-xs font-semibold">
              {t.exam.chooseChapter}
            </label>
            <Select
              id={`${idPrefix}-chapter`}
              value={chapter === null ? '' : String(chapters.indexOf(chapter))}
              onChange={(e) => setChapter(e.target.value === '' ? null : chapters[Number(e.target.value)])}
            >
              <option value="">{t.exam.chapterPlaceholder}</option>
              {chapters.map((name, i) => (
                <option key={name} value={i}>
                  {name || t.banks.noChapter}
                </option>
              ))}
            </Select>
          </div>
        )}

        {!(scope === 'chapter' && chapter === null) && (
          <p role="status" className="text-sm font-semibold text-[var(--oq-text-soft)]">
            {t.exam.matching(match.gradable.length, match.ungradableCount)}
          </p>
        )}
      </>
    ),
  }
}
