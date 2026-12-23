import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { t } from '../../i18n/vi'
import { LogoMark } from '../Logo'
import { ButtonLink, IconButton } from '../ui/Button'
import { IconMoon, IconPlus, IconSearch, IconSun } from '../ui/Icon'
import { useSettings } from '../../store/useSettings'

const NAV_ITEMS = [
  { to: '/', label: t.nav.home, end: true },
  { to: '/library', label: t.nav.library, end: false },
  { to: '/stats', label: t.nav.stats, end: false },
  { to: '/settings', label: t.nav.settings, end: false },
]

export function TopNav() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [query, setQuery] = useState('')
  const { update } = useSettings()

  // "/" jumps to whichever search box the page has: the bar's, or the library's own.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.key !== '/' || target.closest?.('input, textarea, select, [role="dialog"]')) return
      const box = document.querySelector<HTMLInputElement>('[data-search]')
      if (!box) return
      e.preventDefault()
      box.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const isDark = document.documentElement.dataset.theme === 'dark'

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--oq-line)] bg-[var(--oq-surface)] pt-safe px-safe">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label={t.app.home}>
          <LogoMark />
          <span className="text-xl font-bold tracking-tight">{t.app.name}</span>
        </Link>

        {/* One nav: in the bar from tablets up, along the bottom edge on phones
            where a thumb can reach it. */}
        <nav
          aria-label={t.nav.label}
          className={clsx(
            'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:border-t max-md:border-[var(--oq-line)]',
            'max-md:bg-[var(--oq-surface)] max-md:pb-safe max-md:px-safe md:static',
          )}
        >
          <div className="flex items-center md:gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  clsx(
                    'text-sm font-semibold transition-colors md:rounded-lg md:px-3 md:py-2',
                    'max-md:flex max-md:h-14 max-md:flex-1 max-md:items-center max-md:justify-center max-md:border-t-2',
                    'max-md:active:bg-[var(--oq-surface-2)]',
                    isActive
                      ? 'text-indigo-ink max-md:border-indigo-oq md:bg-indigo-soft'
                      : 'text-[var(--oq-text-soft)] hover:text-[var(--oq-text)] max-md:border-transparent',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        </nav>

        {pathname !== '/library' && (
          <form
            role="search"
            className="relative ml-auto hidden min-w-0 max-w-xs flex-1 lg:block"
            onSubmit={(e) => {
              e.preventDefault()
              navigate(`/library?q=${encodeURIComponent(query)}`)
            }}
          >
            <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--oq-text-faint)]" />
            <input
              data-search
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.nav.search}
              aria-label={t.nav.search}
              className="h-10 w-full rounded-full border border-transparent bg-[var(--oq-bg)] pl-11 pr-4 text-base outline-none transition-colors focus:border-indigo-oq pointer-fine:text-sm"
            />
          </form>
        )}

        <div
          className={clsx(
            'ml-auto flex items-center gap-2',
            pathname !== '/library' && 'lg:ml-0',
          )}
        >
          {pathname !== '/library' && (
            <IconButton
              label={t.nav.openSearch}
              className="lg:hidden"
              onClick={() => navigate('/library', { state: { search: true } })}
            >
              <IconSearch />
            </IconButton>
          )}
          <IconButton
            // Settings has it too; a phone's bar has room for one of the two.
            className="max-sm:hidden"
            label={isDark ? t.nav.toLight : t.nav.toDark}
            onClick={() => update({ theme: isDark ? 'light' : 'dark' })}
          >
            {isDark ? <IconSun /> : <IconMoon />}
          </IconButton>
          {pathname !== '/create' && (
            <ButtonLink to="/create" size="sm" icon={<IconPlus width={16} height={16} />}>
              {t.nav.create}
            </ButtonLink>
          )}
        </div>
      </div>
    </header>
  )
}
