import type { TopicStats } from '../lib/bankStats'
import { formatPercent } from '../lib/format'
import { t } from '../i18n/vi'

/** One line of numbers for a chapter, bank or subject. */
export function TopicProgress({ stats }: { stats: TopicStats }) {
  return (
    <p className="text-[13px] text-[var(--oq-text-soft)]">
      {[
        t.stats.questionsDone(stats.done, stats.total),
        ...(stats.accuracy !== null
          ? [t.stats.accuracy(formatPercent(stats.accuracy))]
          : stats.answers > 0
            ? [t.stats.tooFewAnswers]
            : []),
      ].join(' · ')}
      {stats.review > 0 && (
        <span className="font-semibold text-coral-ink"> · {t.stats.toReview(stats.review)}</span>
      )}
    </p>
  )
}
