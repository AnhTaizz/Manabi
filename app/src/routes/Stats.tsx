import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { Page } from '../components/layout/AppShell'
import { EmptyState } from '../components/SetCard'
import { ButtonLink } from '../components/ui/Button'
import { TopicProgress } from '../components/TopicProgress'
import { ProgressBar } from '../components/ui/Progress'
import { useAsync } from '../hooks/useAsync'
import { db } from '../lib/db'
import { subjectStats, type SubjectStats } from '../lib/bankStats'
import { listQuestionBanks } from '../store/questionBanks'
import { listSets } from '../store/sets'
import { isComplete } from '../lib/complete'
import { tallyMastery } from '../lib/scheduler'
import { t } from '../i18n/vi'
import { formatMs, formatNumber, formatPercent, formatRelative } from '../lib/format'
import type { ModeStats, Progress, StudySet } from '../lib/types'

interface Row {
  set: StudySet
  mastered: number
  learning: number
  total: number
  percent: number
  stats: ModeStats[]
}

async function loadStats(): Promise<{ rows: Row[]; progress: Progress[]; subjects: SubjectStats[] }> {
  const [sets, progress, modeStats, banks, questions, questionProgress] = await Promise.all([
    listSets(),
    db.progress.toArray(),
    db.modeStats.toArray(),
    listQuestionBanks(),
    db.questions.toArray(),
    db.questionProgress.toArray(),
  ])

  const progressBySet = new Map<string, Map<string, Progress>>()
  for (const row of progress) {
    let byTerm = progressBySet.get(row.setId)
    if (!byTerm) {
      byTerm = new Map()
      progressBySet.set(row.setId, byTerm)
    }
    byTerm.set(row.termId, row)
  }

  const statsBySet = new Map<string, ModeStats[]>()
  for (const row of modeStats) {
    let list = statsBySet.get(row.setId)
    if (!list) {
      list = []
      statsBySet.set(row.setId, list)
    }
    list.push(row)
  }

  const rows = sets.map((set) => {
    const tally = tallyMastery(set.terms.filter(isComplete), progressBySet.get(set.id) ?? new Map())
    return {
      set,
      mastered: tally.mastered,
      learning: tally.learning,
      total: tally.total,
      percent: tally.percent,
      stats: statsBySet.get(set.id) ?? [],
    }
  })

  return { rows, progress, subjects: subjectStats(banks, questions, questionProgress) }
}

export default function Stats() {
  const { value, loading } = useAsync(loadStats, [])

  // Derived from `value` itself: defaulting to `[]` outside the memo would
  // hand it a fresh array every render and defeat the memo entirely.
  const totals = useMemo(() => {
    const rows = value?.rows ?? []
    const progress = value?.progress ?? []
    const terms = rows.reduce((n, row) => n + row.total, 0)
    const mastered = rows.reduce((n, row) => n + row.mastered, 0)
    const learning = rows.reduce((n, row) => n + row.learning, 0)
    const answers = progress.reduce((n, p) => n + p.correct + p.incorrect, 0)
    const correct = progress.reduce((n, p) => n + p.correct, 0)
    return {
      terms,
      mastered,
      learning,
      answers,
      accuracy: answers === 0 ? 0 : Math.round((correct / answers) * 100),
      percent: terms === 0 ? 0 : Math.round((mastered / terms) * 100),
    }
  }, [value])

  const rows = value?.rows ?? []
  const subjects = value?.subjects ?? []

  if (loading) return <Page />

  if (rows.length === 0 && subjects.length === 0) {
    return (
      <Page width="max-w-2xl">
        <h1 className="text-2xl font-bold sm:text-3xl">{t.stats.title}</h1>
        <div className="mt-8">
          <EmptyState
            title={t.stats.empty}
            body={t.stats.emptyBody}
            action={<ButtonLink to="/create?import=1">{t.home.importData}</ButtonLink>}
          />
        </div>
      </Page>
    )
  }

  return (
    <Page width="max-w-[1000px]">
      <h1 className="text-2xl font-bold sm:text-3xl">{t.stats.title}</h1>
      {rows.length > 0 && <section className="mt-6 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-5">
        <p className="text-xl font-bold">{t.stats.mastered(totals.mastered, totals.terms)}</p>
        <ProgressBar className="mt-3" value={totals.percent} color="var(--color-mint)" />
        <p className="mt-3 text-sm text-[var(--oq-text-soft)]">
          {[
            t.stats.learning(totals.learning),
            ...(totals.answers > 0
              ? [t.stats.accuracy(formatPercent(totals.accuracy)), t.stats.answers(totals.answers)]
              : []),
          ].join(' · ')}
        </p>
      </section>}

      {subjects.length > 0 && (
        <section className="mt-8" aria-labelledby="by-subject">
          <h2 id="by-subject" className="mb-4 text-lg font-bold">{t.stats.bySubject}</h2>
          <div className="space-y-3">
            {subjects.map((s) => (
              <div
                key={s.subject}
                className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-4"
              >
                <h3 className="font-bold wrap-anywhere">{s.subject || t.stats.noSubject}</h3>
                <TopicProgress stats={s} />
                <ul className="mt-2 divide-y divide-[var(--oq-line)] border-t border-[var(--oq-line)]">
                  {s.banks.map((bank) => (
                    <li key={bank.id}>
                      <Link to={`/bank/${bank.id}`} className="block py-2.5 hover:text-indigo-ink">
                        <span className="text-sm font-semibold wrap-anywhere">{bank.title}</span>
                        <TopicProgress stats={bank} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {rows.length > 0 && <section className="mt-8">
        <h2 className="mb-4 text-lg font-bold">{t.stats.bySet}</h2>
        <div className="space-y-3">
          {rows.map((row, i) => {
            const match = row.stats.find((s) => s.mode === 'match')
            const test = row.stats.find((s) => s.mode === 'test')
            const gravity = row.stats.find((s) => s.mode === 'gravity')
            const lastPlayed = row.stats.reduce((max, s) => Math.max(max, s.lastPlayed), 0)

            return (
              <motion.div
                key={row.set.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 8) * 0.03 }}
              >
                <Link
                  to={`/set/${row.set.id}`}
                  className="block rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-4 transition-colors hover:border-indigo-oq"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-bold">{row.set.title}</span>
                    <span className="text-[13px] text-[var(--oq-text-soft)]">
                      {t.stats.mastered(row.mastered, row.total)}
                      {lastPlayed > 0 && ` · ${formatRelative(lastPlayed)}`}
                    </span>
                  </div>
                  <ProgressBar className="mt-2.5" value={row.percent} color="var(--color-mint)" />
                  {(match || test || gravity) && (
                    <div className="mt-3 flex flex-wrap gap-4 text-[13px] text-[var(--oq-text-soft)]">
                      {test?.bestScore !== undefined && <span>{t.stats.bestTest(test.bestScore)}</span>}
                      {match?.bestMs !== undefined && (
                        <span>{t.stats.bestMatch(formatMs(match.bestMs))}</span>
                      )}
                      {gravity?.bestScore !== undefined && (
                        <span>{t.stats.bestGravity(formatNumber(gravity.bestScore))}</span>
                      )}
                    </div>
                  )}
                </Link>
              </motion.div>
            )
          })}
        </div>
      </section>}
    </Page>
  )
}
