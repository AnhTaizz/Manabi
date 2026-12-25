import { Page } from '../components/layout/AppShell'
import { SetCard, SetCardGrid } from '../components/SetCard'
import { Link } from 'react-router-dom'
import { ButtonLink } from '../components/ui/Button'
import { ProgressBar } from '../components/ui/Progress'
import { useAsync } from '../hooks/useAsync'
import { t } from '../i18n/vi'
import { formatRelative } from '../lib/format'
import { DEFAULT_REVIEW_SIZE } from '../lib/types'
import { byRecency, listActivity, type SetActivity } from '../store/activity'
import { listQuestionBanks } from '../store/questionBanks'
import { loadReviewPlan } from '../store/review'
import { useSettings } from '../store/useSettings'

const OTHERS_SHOWN = 6

/** The set to pick up again, with studying one tap away. */
function UpNext({ activity, className = '' }: { activity: SetActivity; className?: string }) {
  const { set, mastered, learning, known, total, lastStudied } = activity
  return (
    <section
      className={`rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-5 sm:p-7 ${className}`}
    >
      <h1 className="text-sm font-semibold text-[var(--oq-text-soft)]">
        {lastStudied > 0 ? t.home.lastStudied : t.home.readyToStudy}
      </h1>
      <p className="mt-1 text-2xl font-bold leading-snug wrap-anywhere">{set.title}</p>
      <p className="mt-1 text-sm text-[var(--oq-text-soft)]">
        {[
          t.home.masteredOf(mastered, total),
          learning > 0 && t.common.learningN(learning),
          known > 0 && mastered < total && t.common.knownN(known),
          lastStudied > 0 ? t.home.studiedAt(formatRelative(lastStudied)) : t.home.notStudied,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <ProgressBar className="mt-4" value={mastered} max={total} color="var(--color-mint)" />
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <ButtonLink to={`/set/${set.id}/flashcards`} className="max-sm:flex-1">
          {t.modes.flashcards.label}
        </ButtonLink>
        <ButtonLink to={`/set/${set.id}/learn`} variant="secondary" className="max-sm:flex-1">
          {t.modes.learn.label}
        </ButtonLink>
        <ButtonLink to={`/set/${set.id}`} variant="ghost" className="max-sm:w-full">
          {t.home.openSet}
        </ButtonLink>
      </div>
    </section>
  )
}

export default function Home() {
  const { settings } = useSettings()
  const { value: activity, loading } = useAsync(listActivity, [])
  const { value: banks = [], loading: banksLoading } = useAsync(listQuestionBanks, [])
  const { value: review, loading: reviewLoading } = useAsync(loadReviewPlan, [])

  if (loading || banksLoading || reviewLoading || !activity || !review) return <Page />

  if (activity.length === 0 && banks.length === 0) {
    return (
      <Page width="max-w-xl">
        <div className="py-10 text-center sm:py-20">
          <h1 className="text-2xl font-bold">{t.home.emptyTitle}</h1>
          <p className="mx-auto mt-3 max-w-md text-[var(--oq-text-soft)]">{t.home.emptyBody}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink to="/create?import=1">{t.home.importData}</ButtonLink>
            <ButtonLink to="/create" variant="secondary">
              {t.home.typeCards}
            </ButtonLink>
            <ButtonLink to="/banks/import" variant="secondary">
              {t.banks.importBank}
            </ButtonLink>
          </div>
          <p className="mt-8 text-sm text-[var(--oq-text-soft)]">
            {t.home.haveBackup}{' '}
            <Link to="/settings" className="font-semibold text-indigo-ink underline">
              {t.home.restore}
            </Link>
          </p>
        </div>
      </Page>
    )
  }

  const ranked = [...activity].sort(byRecency)
  const upNext = ranked.find((a) => a.lastStudied > 0) ?? ranked[0]
  const others = ranked.filter((a) => a !== upNext)
  const size = settings.reviewSize ?? DEFAULT_REVIEW_SIZE
  const dueCount = review.due.length
  const dueSets = new Set(review.due.map((c) => c.set.id)).size

  return (
    <Page>
      {dueCount > 0 ? (
        <section
          aria-label={t.review.title}
          className="rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-5 sm:p-7"
        >
          <h2 className="text-sm font-semibold text-[var(--oq-text-soft)]">{t.review.title}</h2>
          <p className="mt-1 text-2xl font-bold leading-snug">{t.review.dueToday(dueCount)}</p>
          <p className="mt-1 text-sm text-[var(--oq-text-soft)]">{t.review.fromSets(dueSets)}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <ButtonLink to="/review" className="max-sm:flex-1">
              {t.review.start(Math.min(dueCount, size))}
            </ButtonLink>
          </div>
        </section>
      ) : review.tomorrow > 0 ? (
        <p className="mb-4 text-sm text-[var(--oq-text-soft)]">
          {`${t.review.nothingToday}. ${t.review.tomorrow(review.tomorrow)}.`}
        </p>
      ) : null}
      {upNext && <UpNext activity={upNext} className={dueCount > 0 ? 'mt-6' : ''} />}
      {banks.length > 0 && (
        <section className={upNext ? 'mt-8' : ''}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{t.banks.onlyBanks}</h2>
            <ButtonLink to="/banks/import" variant="ghost" size="sm">
              {t.banks.importBank}
            </ButtonLink>
          </div>
          <SetCardGrid>
            {banks.slice(0, 4).map((bank) => (
              <Link
                key={bank.id}
                to={`/bank/${bank.id}`}
                className="flex flex-col justify-between rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-5 transition-colors hover:border-indigo-oq"
              >
                <div className="min-w-0">
                  <span className="rounded bg-indigo-soft px-2 py-0.5 text-[11px] font-bold text-indigo-ink">
                    {t.banks.badge}
                  </span>
                  <h3 className="mt-2 line-clamp-2 text-base font-bold wrap-anywhere">{bank.title}</h3>
                </div>
                <p className="mt-3 text-xs font-semibold text-[var(--oq-text-faint)]">
                  {t.banks.questionsCount(bank.questionCount)}
                </p>
              </Link>
            ))}
          </SetCardGrid>
        </section>
      )}
      {others.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-bold">{t.home.otherSets}</h2>
          <SetCardGrid>
            {others.slice(0, OTHERS_SHOWN).map((a) => (
              <SetCard key={a.set.id} activity={a} />
            ))}
          </SetCardGrid>
          {others.length > OTHERS_SHOWN && (
            <div className="mt-6 flex justify-center">
              <ButtonLink to="/library" variant="secondary">
                {t.home.openLibrary(activity.length)}
              </ButtonLink>
            </div>
          )}
        </section>
      )}
    </Page>
  )
}
