import { Link } from 'react-router-dom'
import { t } from '../i18n/vi'
import { formatRelative } from '../lib/format'
import type { SetActivity } from '../store/activity'
import { ProgressBar } from './ui/Progress'

export function SetCard({ activity, folderName }: { activity: SetActivity; folderName?: string }) {
  const { set, mastered, total, lastStudied } = activity
  const percent = total === 0 ? 0 : Math.round((mastered / total) * 100)

  return (
    <Link
      to={`/set/${set.id}`}
      className="flex h-full flex-col rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-5 transition-colors hover:border-indigo-oq active:bg-[var(--oq-surface-2)]"
    >
      <h3 className="line-clamp-2 text-[17px] font-bold leading-snug wrap-anywhere">{set.title}</h3>
      {set.description && (
        <p className="mt-1 line-clamp-2 text-sm text-[var(--oq-text-soft)]">{set.description}</p>
      )}
      <div className="mt-auto pt-3">
        {percent > 0 && (
          <div className="mb-2 flex items-center gap-3">
            <ProgressBar
              value={percent}
              color="var(--color-mint)"
              label={t.card.masteredPercent(percent)}
            />
            <span className="shrink-0 text-xs font-semibold text-[var(--oq-text-soft)]">
              {t.card.masteredPercent(percent)}
            </span>
          </div>
        )}
        <p className="text-[13px] text-[var(--oq-text-faint)]">
          {[
            t.common.cards(set.terms.length),
            folderName,
            lastStudied > 0
              ? t.card.studied(formatRelative(lastStudied))
              : t.card.updated(formatRelative(set.updatedAt)),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
    </Link>
  )
}

export function SetCardGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--oq-line)] px-6 py-12 text-center">
      <p className="text-lg font-bold">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-[15px] text-[var(--oq-text-soft)]">{body}</p>
      {action && <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  )
}
