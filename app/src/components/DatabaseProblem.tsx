import { Button } from './ui/Button'
import { t } from '../i18n/vi'

export function DatabaseProblem({ kind }: { kind: 'blocked' | 'failed' }) {
  const title = kind === 'blocked' ? t.db.blockedTitle : t.db.failedTitle
  const body = kind === 'blocked' ? t.db.blockedBody : t.db.failedBody

  return (
    <main className="flex min-h-full items-center justify-center bg-[var(--oq-bg)] p-6 text-[var(--oq-text)]">
      <section
        role="alert"
        className="w-full max-w-md rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-6 oq-shadow"
      >
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--oq-text-soft)]">{body}</p>
        <div className="mt-6 flex justify-end">
          <Button onClick={() => window.location.reload()}>{t.db.retry}</Button>
        </div>
      </section>
    </main>
  )
}
