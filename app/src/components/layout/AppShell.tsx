import { useOutlet, useLocation } from 'react-router-dom'
import { useLayoutEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { TopNav } from './TopNav'
import { InstallBanner } from '../InstallBanner'
import { BackupBanner } from '../BackupBanner'
import { useAsync } from '../../hooks/useAsync'
import { hasAnySets } from '../../store/sets'

/** Chromeless routes: study modes and exam sessions take over the whole viewport. */
const FULL_BLEED =
  /(^\/review\/?$|\/set\/[^/]+\/(flashcards|learn|write|spell|test|match|gravity)|\/bank\/[^/]+\/(practice|exam))/

/**
 * Holds the outlet element captured at mount.
 *
 * AnimatePresence keeps the outgoing page mounted while it animates out, but
 * `useOutlet()` returns the *incoming* route as soon as the URL changes. Without
 * this freeze the new page renders inside the outgoing wrapper, then mounts a
 * second time when the key swaps — remounting discards any state the user set
 * during the transition, and the exiting page briefly shows the wrong content.
 */
function FrozenOutlet() {
  const [outlet] = useState(useOutlet())
  return outlet
}

export function AppShell() {
  const location = useLocation()
  const fullBleed = FULL_BLEED.test(location.pathname)

  // React Router keeps the scroll position across navigations, which lands you
  // halfway down a set page after creating it. Start each route at the top.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  const onHome = location.pathname === '/'
  const { value: hasSets } = useAsync(
    () => (onHome ? hasAnySets() : Promise.resolve(false)),
    [onHome],
  )

  return (
    <div className="flex min-h-full flex-col">
      {!fullBleed && <TopNav />}
      {/* Reminders stay on the home page rather than following every screen. */}
      {onHome && <InstallBanner hasSets={Boolean(hasSets)} />}
      {onHome && <BackupBanner />}
      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
          className={fullBleed ? 'flex-1' : 'flex-1 max-md:pb-20'}
        >
          <FrozenOutlet />
        </motion.main>
      </AnimatePresence>
    </div>
  )
}

export function Page({
  children,
  width = 'max-w-[1000px]',
  className = '',
}: {
  children?: React.ReactNode
  width?: string
  className?: string
}) {
  return (
    <div className={`oq-gutter mx-auto w-full ${width} py-6 sm:py-8 ${className}`}>{children}</div>
  )
}
