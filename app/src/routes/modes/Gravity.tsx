import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import clsx from 'clsx'
import { ModeChrome, ModeLoading, NotEnoughTerms } from '../../components/study/ModeChrome'
import { Button } from '../../components/ui/Button'
import { Segmented } from '../../components/ui/Toggle'
import { t } from '../../i18n/vi'
import NotFound from '../NotFound'
import { useExitStudy } from '../../hooks/useExitStudy'
import { useStudySet } from '../../hooks/useStudySet'
import { useAsync } from '../../hooks/useAsync'
import { loadModeStats, recordAnswer, recordModeStats } from '../../store/progress'
import { useSettings } from '../../store/useSettings'
import { answerSide } from '../../lib/buildTest'
import { answerOptions, grade } from '../../lib/grade'
import { formatNumber } from '../../lib/format'
import { shuffle } from '../../lib/shuffle'
import {
  STARTING_LIVES,
  TERMS_PER_LEVEL,
  TICK_MS,
  fallDurationMs,
  levelFor,
  pointsFor,
  type Difficulty,
} from '../../lib/gravity'
import type { Term } from '../../lib/types'

type Phase = 'ready' | 'playing' | 'over'

interface Falling {
  term: Term
  /** 0 at the top, 1 at the ground. */
  progress: number
  lane: number
}

export default function Gravity() {
  const { id = '' } = useParams()
  const exit = useExitStudy(id)
  const { set, loading } = useStudySet(id)
  const { settings } = useSettings()
  const { value: stats } = useAsync(() => loadModeStats(id), [id])

  const [phase, setPhase] = useState<Phase>('ready')
  const [difficulty, setDifficulty] = useState<Difficulty>('normal')
  const [queue, setQueue] = useState<Term[]>([])
  const [falling, setFalling] = useState<Falling | null>(null)
  const [typed, setTyped] = useState('')
  const [score, setScore] = useState(0)
  const [level, setLevel] = useState(1)
  const [lives, setLives] = useState(STARTING_LIVES)
  const [answeredCount, setAnsweredCount] = useState(0)
  const [flash, setFlash] = useState<'hit' | 'miss' | null>(null)
  const [lastMissed, setLastMissed] = useState<Term | null>(null)
  const [isBest, setIsBest] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const best = stats?.get('gravity')?.bestScore
  const promptSide = settings.promptSide
  const fallMs = useMemo(() => fallDurationMs(difficulty, level), [difficulty, level])

  const nextTerm = useCallback(
    (from: Term[]): { term: Term | null; rest: Term[] } => {
      if (from.length > 0) return { term: from[0], rest: from.slice(1) }
      const refilled = shuffle(set?.terms ?? [])
      return { term: refilled[0] ?? null, rest: refilled.slice(1) }
    },
    [set?.terms],
  )

  const spawn = useCallback(
    (from: Term[]) => {
      const { term, rest } = nextTerm(from)
      if (!term) return
      setQueue(rest)
      setFalling({ term, progress: 0, lane: Math.floor(Math.random() * 3) })
      setTyped('')
    },
    [nextTerm],
  )

  const start = useCallback(() => {
    if (!set) return
    const deck = shuffle(set.terms)
    setScore(0)
    setLevel(1)
    setLives(STARTING_LIVES)
    setAnsweredCount(0)
    setLastMissed(null)
    setPhase('playing')
    spawn(deck)
  }, [set, spawn])

  const endGame = useCallback(
    async (finalScore: number) => {
      setPhase('over')
      setFalling(null)
      setIsBest(best === undefined || finalScore > best)
      await recordModeStats(id, 'gravity', { score: finalScore })
    },
    [best, id],
  )

  const handleMiss = useCallback(
    async (term: Term) => {
      setFlash('miss')
      setLastMissed(term)
      await recordAnswer(id, term.id, false, 'play')
      const remaining = lives - 1
      setLives(remaining)
      setTimeout(() => setFlash(null), 400)
      if (remaining <= 0) {
        await endGame(score)
        return
      }
      spawn(queue)
    },
    [endGame, id, lives, queue, score, spawn],
  )

  // The fall. One interval drives the whole game.
  useEffect(() => {
    if (phase !== 'playing' || !falling) return
    const step = TICK_MS / fallMs
    const timer = setInterval(() => {
      setFalling((current) => {
        if (!current) return current
        const progress = current.progress + step
        if (progress >= 1) {
          void handleMiss(current.term)
          return null
        }
        return { ...current, progress }
      })
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [falling, fallMs, handleMiss, phase])

  useEffect(() => {
    if (phase === 'playing') inputRef.current?.focus()
  }, [phase, falling?.term.id])

  const submit = useCallback(async () => {
    if (!falling || !set || phase !== 'playing') return
    const options = answerOptions(set, falling.term, answerSide(promptSide))
    const expected = promptSide === 'term' ? falling.term.definition : falling.term.term
    if (grade(typed, expected, settings.typoTolerance, options) === 'incorrect') return

    const nextScore = score + pointsFor(level, falling.progress)
    const nextAnswered = answeredCount + 1
    setScore(nextScore)
    setAnsweredCount(nextAnswered)
    setLevel(levelFor(nextAnswered))
    setFlash('hit')
    setTimeout(() => setFlash(null), 300)
    await recordAnswer(id, falling.term.id, true, 'play')
    spawn(queue)
  }, [
    answeredCount,
    falling,
    id,
    level,
    phase,
    promptSide,
    queue,
    score,
    set,
    settings.typoTolerance,
    spawn,
    typed,
  ])

  if (loading) return <ModeLoading />
  if (!set) return <NotFound />
  if (set.terms.length < 2) return <NotEnoughTerms setId={id} need={2} />

  const promptText = falling
    ? promptSide === 'term'
      ? falling.term.term
      : falling.term.definition
    : ''

  return (
    <ModeChrome
      setId={id}
      title="Gravity"
      subtitle={set.title}
      actions={
        phase === 'playing' && (
          <div className="flex items-center gap-3 text-sm font-bold">
            <span className="rounded-full bg-[var(--oq-surface)] px-3 py-1.5 tabular-nums">
              {formatNumber(score)}
            </span>
            <span className="rounded-full bg-[var(--oq-surface)] px-3 py-1.5">{t.gravity.level(level)}</span>
            <span role="img" aria-label={t.gravity.lives(lives)} className="tracking-widest">
              {'♥'.repeat(lives)}
              <span className="opacity-25">{'♥'.repeat(STARTING_LIVES - lives)}</span>
            </span>
          </div>
        )
      }
    >
      <div className="mx-auto flex w-full max-w-[860px] flex-1 flex-col px-4 py-6 sm:px-6">
        <AnimatePresence mode="wait">
          {phase === 'ready' && (
            <motion.div
              key="ready"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="m-auto max-w-md rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-8 py-10 text-center oq-shadow"
            >
              <h1 className="text-2xl font-bold">Gravity</h1>
              <p className="mt-3 text-sm text-[var(--oq-text-soft)]">
                {t.gravity.intro(TERMS_PER_LEVEL)}
              </p>
              <div className="mt-6 flex justify-center">
                <Segmented
                  value={difficulty}
                  onChange={setDifficulty}
                  label={t.gravity.difficulty}
                  options={[
                    { value: 'easy', label: t.gravity.easy },
                    { value: 'normal', label: t.gravity.normal },
                    { value: 'hard', label: t.gravity.hard },
                  ]}
                />
              </div>
              {best !== undefined && (
                <p className="mt-5 text-sm font-bold">
                  {t.gravity.highScore}{' '}
                  <span className="text-indigo-ink">{formatNumber(best)}</span>
                </p>
              )}
              <Button size="lg" className="mt-6" onClick={start}>
                {t.gravity.start}
              </Button>
            </motion.div>
          )}

          {phase === 'over' && (
            <motion.div
              key="over"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="m-auto max-w-md rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-8 py-10 text-center oq-shadow"
            >
              <p className="text-[13px] font-semibold text-[var(--oq-text-soft)]">
                {isBest ? t.gravity.newBest : t.gravity.over}
              </p>
              <p className="mt-3 text-5xl font-extrabold tabular-nums">
                {formatNumber(score)}
              </p>
              <p className="mt-2 text-sm text-[var(--oq-text-soft)]">
                {t.gravity.summary(answeredCount, level)}
              </p>
              {lastMissed && (
                <p className="mt-4 rounded-lg bg-[var(--oq-bg)] px-4 py-3 text-sm">
                  <span className="font-semibold">{lastMissed.term}</span>
                  <span className="text-[var(--oq-text-soft)]">: {lastMissed.definition}</span>
                </p>
              )}
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Button onClick={start}>{t.gravity.again}</Button>
                <Button variant="secondary" onClick={exit}>
                  {t.common.backToSet}
                </Button>
              </div>
            </motion.div>
          )}

          {phase === 'playing' && (
            <motion.div
              key="play"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-1 flex-col"
            >
              <div
                className={clsx(
                  'relative flex-1 overflow-hidden rounded-2xl border transition-colors',
                  flash === 'hit' && 'border-mint bg-mint-soft',
                  flash === 'miss' && 'border-coral bg-coral-soft',
                  !flash && 'border-[var(--oq-line)] bg-[var(--oq-surface)]',
                )}
                style={{ minHeight: 'clamp(300px, 46svh, 460px)' }}
              >
                {/* Ground line */}
                <div className="absolute inset-x-0 bottom-10 border-t-2 border-dashed border-[var(--oq-line)]" />

                {falling && (
                  <div
                    className="absolute w-full px-4"
                    style={{
                      top: `calc(${falling.progress * 100}% - ${falling.progress * 72}px)`,
                    }}
                  >
                    <div
                      className={clsx(
                        'w-fit rounded-xl px-5 py-3 text-center oq-shadow',
                        'bg-indigo-oq text-white',
                      )}
                      style={{
                        // Long prompts stay in the first lane, where they fit.
                        marginLeft: `${promptText.length > 24 ? 0 : falling.lane * 28}%`,
                      }}
                    >
                      <span
                        data-testid="falling-prompt"
                        lang={promptSide === 'term' ? set.termLang : set.defLang}
                        className="text-base font-semibold sm:text-lg"
                      >
                        {promptText}
                      </span>
                    </div>
                  </div>
                )}

                {flash === 'miss' && lastMissed && (
                  <motion.p
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="absolute inset-x-0 bottom-3 text-center text-sm font-bold text-coral-ink"
                  >
                    {lastMissed.term}: {lastMissed.definition}
                  </motion.p>
                )}
              </div>

              <div className="mt-4">
                <label htmlFor="gravity-input" className="sr-only">
                  {t.gravity.field}
                </label>
                <input
                  id="gravity-input"
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                    e.preventDefault()
                    void submit()
                  }}
                  placeholder={t.gravity.placeholder}
                  lang={promptSide === 'term' ? set.defLang : set.termLang}
                  autoCapitalize="off"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full rounded-xl border-2 border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-4 text-lg font-semibold outline-none transition-colors focus:border-indigo-oq"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ModeChrome>
  )
}
