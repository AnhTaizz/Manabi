import { Page } from '../components/layout/AppShell'
import { SetCard, SetCardGrid } from '../components/SetCard'
import { Link } from 'react-router-dom'
import { ButtonLink } from '../components/ui/Button'
import { ProgressBar } from '../components/ui/Progress'
import { useAsync } from '../hooks/useAsync'
import { t } from '../i18n/vi'
import { formatRelative } from '../lib/format'
import { byRecency, listActivity, type SetActivity } from '../store/activity'

const OTHERS_SHOWN = 6

/** The set to pick up again, with studying one tap away. */
function UpNext({ activity }: { activity: SetActivity }) {
  const { set, mastered, learning, known, total, lastStudied } = activity
  return (
    <section className="rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-5 sm:p-7">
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
  const { value: activity, loading } = useAsync(listActivity, [])

  if (loading || !activity) return <Page />

  if (activity.length === 0) {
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

  return (
    <Page>
      <UpNext activity={upNext} />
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
