import { Page } from '../components/layout/AppShell'
import { t } from '../i18n/vi'
import { ButtonLink } from '../components/ui/Button'

export default function NotFound() {
  return (
    <Page width="max-w-xl" className="text-center">
      <h1 className="mt-16 text-6xl font-extrabold text-indigo-ink">404</h1>
      <p className="mt-4 text-lg font-semibold">{t.notFound.title}</p>
      <p className="mt-2 text-sm text-[var(--oq-text-soft)]">
        {t.notFound.body}
      </p>
      <ButtonLink to="/" className="mt-8">
        {t.notFound.action}
      </ButtonLink>
    </Page>
  )
}
