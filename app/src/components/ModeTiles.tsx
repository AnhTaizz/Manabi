import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { FROM_SET } from '../hooks/useExitStudy'
import { t } from '../i18n/vi'
import type { StudyMode } from '../lib/types'
import {
  IconBrain,
  IconCards,
  IconGravity,
  IconMatch,
  IconPencil,
  IconSpell,
  IconTest,
} from './ui/Icon'

interface ModeMeta {
  mode: StudyMode
  icon: ReactNode
}

const STUDY: ModeMeta[] = [
  { mode: 'flashcards', icon: <IconCards /> },
  { mode: 'learn', icon: <IconBrain /> },
  { mode: 'write', icon: <IconPencil /> },
  { mode: 'spell', icon: <IconSpell /> },
  { mode: 'test', icon: <IconTest /> },
]

const GAMES: ModeMeta[] = [
  { mode: 'match', icon: <IconMatch /> },
  { mode: 'gravity', icon: <IconGravity /> },
]

const TILE =
  'flex items-center gap-3 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] ' +
  'transition-colors hover:border-indigo-oq active:bg-[var(--oq-surface-2)]'

/** Studying first; the two games are still one tap away, just quieter. */
export function ModeTiles({ setId }: { setId: string }) {
  return (
    <>
      <section>
        <h2 className="mb-3 text-lg font-bold">{t.set.study}</h2>
        <div className="grid gap-2 md:grid-cols-5 md:gap-3">
          {STUDY.map(({ mode, icon }) => (
            <Link
              key={mode}
              to={`/set/${setId}/${mode}`}
              state={FROM_SET}
              className={`${TILE} px-4 py-3 md:flex-col md:items-start md:p-4`}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-indigo-soft text-indigo-ink">
                {icon}
              </span>
              <span className="min-w-0">
                <span className="block font-bold">{t.modes[mode].label}</span>
                <span className="block text-[13px] leading-snug text-[var(--oq-text-soft)]">
                  {t.modes[mode].blurb}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-6">
        <h2 className="mb-3 text-sm font-semibold text-[var(--oq-text-soft)]">{t.set.games}</h2>
        <div className="flex flex-wrap gap-2">
          {GAMES.map(({ mode, icon }) => (
            <Link
              key={mode}
              to={`/set/${setId}/${mode}`}
              state={FROM_SET}
              title={t.modes[mode].blurb}
              className={`${TILE} touch-target px-4 py-2 text-sm font-semibold`}
            >
              <span className="text-[var(--oq-text-soft)]">{icon}</span>
              {t.modes[mode].label}
            </Link>
          ))}
        </div>
      </section>
    </>
  )
}
