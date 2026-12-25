import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Page } from '../../components/layout/AppShell'
import { MathText } from '../../components/MathText'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Segmented } from '../../components/ui/Toggle'
import NotFound from '../NotFound'
import { useAsync } from '../../hooks/useAsync'
import { t } from '../../i18n/vi'
import { getExamAttempt } from '../../store/questionBanks'
import { formatScore10, getWrongQuestionIds, gradeQuestion } from '../../lib/examEngine'
import { formatMs, formatPercent } from '../../lib/format'

type ResultFilter = 'all' | 'wrong' | 'unanswered' | 'flagged'

export default function ExamResult() {
  const { id = '', attemptId = '' } = useParams()
  const navigate = useNavigate()
  const { value: attempt, loading } = useAsync(() => getExamAttempt(attemptId), [attemptId])
  const [filter, setFilter] = useState<ResultFilter>('all')

  const wrongIds = useMemo(() => (attempt ? getWrongQuestionIds(attempt) : []), [attempt])

  const visible = useMemo(() => {
    if (!attempt) return []
    const flaggedSet = new Set(attempt.flaggedIds)
    return attempt.questions.filter((q) => {
      const g = gradeQuestion(q, attempt.answers[q.questionId])
      if (filter === 'wrong') return g === 'wrong'
      if (filter === 'unanswered') return g === 'unanswered'
      if (filter === 'flagged') return flaggedSet.has(q.questionId)
      return true
    })
  }, [attempt, filter])

  if (loading) return <Page />
  if (!attempt) return <NotFound />

  return (
    <Page width="max-w-4xl">
      <div className="rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-6">
        <p className="text-xs font-bold uppercase tracking-wide wrap-anywhere text-[var(--oq-text-soft)]">
          {attempt.mode === 'exam' ? t.banks.mockExam : t.banks.practice} · {attempt.bankTitle}
        </p>
        <h1 className="mt-1 text-3xl font-bold tabular-nums text-indigo-ink">
          {t.exam.score10(formatScore10(attempt.rawScore10))}
        </h1>
        <p className="mt-1 text-sm text-[var(--oq-text-soft)]">
          {t.exam.accuracy} <strong>{formatPercent(attempt.accuracyPercent)}</strong> · {t.exam.duration}{' '}
          <strong>
            {attempt.durationMs < 60_000
              ? t.exam.seconds((attempt.durationMs / 1000).toFixed(1).replace('.', ','))
              : formatMs(attempt.durationMs)}
          </strong>
        </p>

        <div className="mt-5 grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl bg-mint-soft p-3 text-mint-ink">
            <p className="text-xs font-semibold">{t.exam.rightLabel}</p>
            <p className="mt-1 text-xl font-bold tabular-nums">{attempt.correct}</p>
          </div>
          <div className="rounded-xl bg-coral-soft p-3 text-coral-ink">
            <p className="text-xs font-semibold">{t.exam.wrongLabel}</p>
            <p className="mt-1 text-xl font-bold tabular-nums">{attempt.wrong}</p>
          </div>
          <div className="rounded-xl bg-[var(--oq-bg)] p-3 text-[var(--oq-text-soft)]">
            <p className="text-xs font-semibold">{t.exam.unanswered}</p>
            <p className="mt-1 text-xl font-bold tabular-nums">{attempt.unanswered}</p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          {wrongIds.length > 0 && (
            <Button
              onClick={() =>
                navigate(`/bank/${id}/practice`, { state: { retryQuestionIds: wrongIds } })
              }
            >
              {t.exam.retryWrong(wrongIds.length)}
            </Button>
          )}
          <ButtonLink to={`/bank/${id}/${attempt.mode === 'exam' ? 'exam' : 'practice'}`} variant="secondary">
            {t.exam.retryAll}
          </ButtonLink>
          <ButtonLink to={`/bank/${id}`} variant="ghost">
            {t.exam.backToBank}
          </ButtonLink>
        </div>
      </div>

      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{t.exam.reviewTitle(visible.length)}</h2>
          <Segmented
            value={filter}
            onChange={setFilter}
            label={t.exam.filterLabel}
            options={[
              { value: 'all', label: t.exam.filterAll },
              { value: 'wrong', label: t.exam.filterWrong(attempt.wrong) },
              { value: 'unanswered', label: t.exam.filterUnanswered(attempt.unanswered) },
              { value: 'flagged', label: t.exam.filterFlagged(attempt.flaggedIds.length) },
            ]}
          />
        </div>

        <ol className="mt-4 space-y-4">
          {visible.map((q) => {
            const picked = attempt.answers[q.questionId] ?? []
            const res = gradeQuestion(q, picked)
            return (
              <li
                key={q.questionId}
                className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                  <span className="text-[var(--oq-text-soft)]">
                    {t.exam.sourceQuestion(q.originalIndex)}
                    {q.type !== 'single_choice' && ` · ${t.banks.questionType(q.type)}`}
                  </span>
                  <span
                    className={
                      'rounded-md px-2 py-0.5 ' +
                      (res === 'correct'
                        ? 'bg-mint-soft text-mint-ink'
                        : res === 'wrong'
                          ? 'bg-coral-soft text-coral-ink'
                          : 'bg-[var(--oq-bg)] text-[var(--oq-text-soft)]')
                    }
                  >
                    {res === 'correct'
                      ? t.exam.correct
                      : res === 'wrong'
                        ? t.exam.wrong
                        : t.exam.unanswered}
                  </span>
                </div>
                <p className="mt-2 font-semibold">
                  <MathText text={q.prompt} />
                </p>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {q.options.map((o, oi) => {
                    const isRight = q.correctOptionIds.includes(o.id)
                    const wasPicked = picked.includes(o.id)
                    let cls = 'text-[var(--oq-text-soft)]'
                    if (isRight) cls = 'bg-mint-soft font-semibold text-mint-ink'
                    else if (wasPicked) cls = 'bg-coral-soft font-semibold text-coral-ink'
                    return (
                      <li key={o.id} className={`rounded-lg px-3 py-1.5 ${cls}`}>
                        <span className="mr-2 font-bold">{String.fromCharCode(65 + oi)}.</span>
                        <MathText text={o.content} />
                        {isRight && (wasPicked ? ` ${t.exam.pickedRight}` : ` ${t.exam.missedRight}`)}
                        {wasPicked && !isRight && ` ${t.exam.pickedWrong}`}
                      </li>
                    )
                  })}
                </ul>
                {q.explanation && (
                  <p className="mt-3 rounded-lg bg-[var(--oq-bg)] px-3.5 py-2.5 text-sm text-[var(--oq-text-soft)]">
                    <strong className="text-[var(--oq-text)]">{t.exam.explanation}: </strong>
                    <MathText text={q.explanation} />
                  </p>
                )}
              </li>
            )
          })}
        </ol>
      </section>
    </Page>
  )
}
