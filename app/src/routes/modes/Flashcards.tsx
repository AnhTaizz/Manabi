import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ModeChrome, ModeLoading, NotEnoughTerms } from '../../components/study/ModeChrome'
import { CardText, FlipCard } from '../../components/study/FlipCard'
import { Button, IconButton } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Segmented, Toggle } from '../../components/ui/Toggle'
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconClose,
  IconPause,
  IconSound,
  IconStar,
} from '../../components/ui/Icon'
import { t } from '../../i18n/vi'
import NotFound from '../NotFound'
import { useDeck, useStudySet } from '../../hooks/useStudySet'
import { useKeyboard } from '../../hooks/useKeyboard'
import { recordModeStats, setKnown } from '../../store/progress'
import { toggleStar } from '../../store/sets'
import { useSettings } from '../../store/useSettings'
import { readPlace, writePlace } from '../../lib/place'
import { speak } from '../../lib/tts'
import type { PromptSide } from '../../lib/types'

const DOUBLE_TAP_MS = 300

type Sorted = Record<string, 'known' | 'learning'>

export default function Flashcards() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { state } = useLocation()
  const { set, loading, reloadSet } = useStudySet(id)
  const { settings, update } = useSettings()

  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [direction, setDirection] = useState(1)
  const [shuffled, setShuffled] = useState(settings.shuffleDefault)
  const [starredOnly, setStarredOnly] = useState(false)
  const [seed, setSeed] = useState(1)
  const [autoplay, setAutoplay] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [sorted, setSorted] = useState<Sorted>({})
  /** When set, the deck is narrowed to just these ids (review-what-you-missed). */
  const [restrictIds, setRestrictIds] = useState<string[] | null>(null)

  const pool = useMemo(
    () =>
      restrictIds ? (set?.terms ?? []).filter((t) => restrictIds.includes(t.id)) : set?.terms,
    [set?.terms, restrictIds],
  )
  const deck = useDeck(pool, { shuffled, starredOnly, seed })

  // Pick up where this set was left. Only the full deck in its own order has a
  // place worth keeping; a shuffled or narrowed one is different next time.
  const wholeDeck = !shuffled && !starredOnly && !restrictIds
  const lookedForPlace = useRef(false)
  useEffect(() => {
    if (!set || lookedForPlace.current) return
    lookedForPlace.current = true
    const place = readPlace(id)
    const at = wholeDeck && place ? set.terms.findIndex((term) => term.id === place) : -1
    // Reading storage once the set has loaded; the ref keeps it to one run.
    // oxlint-disable-next-line react/set-state-in-effect
    if (at > 0) setIndex(at)
  }, [id, set, wholeDeck])
  const current = deck[index]
  const finished = index >= deck.length && deck.length > 0

  useEffect(() => {
    if (!wholeDeck || deck.length === 0 || !lookedForPlace.current) return
    writePlace(id, index > 0 && current ? current.id : null)
  }, [id, wholeDeck, deck.length, index, current])

  const promptSide: PromptSide = settings.promptSide
  const frontText = current ? (promptSide === 'term' ? current.term : current.definition) : ''
  const backText = current ? (promptSide === 'term' ? current.definition : current.term) : ''
  const frontLang = promptSide === 'term' ? set?.termLang : set?.defLang
  const backLang = promptSide === 'term' ? set?.defLang : set?.termLang
  const frontName = promptSide === 'term' ? t.common.term : t.common.definition
  const backName = promptSide === 'term' ? t.common.definition : t.common.term

  const readAloud = () => {
    if (current) speak(flipped ? backText : frontText, (flipped ? backLang : frontLang) ?? 'en-US')
  }

  // A first flip is what counts as having studied, not just opening the page.
  const counted = useRef(false)
  useEffect(() => {
    if (!flipped || counted.current) return
    counted.current = true
    void recordModeStats(id, 'flashcards', {})
  }, [flipped, id])

  const tally = useMemo(() => {
    const values = Object.values(sorted)
    return {
      known: values.filter((v) => v === 'known').length,
      learning: values.filter((v) => v === 'learning').length,
    }
  }, [sorted])

  const go = useCallback(
    (delta: number) => {
      setDirection(delta)
      setFlipped(false)
      setIndex((i) => Math.min(deck.length, Math.max(0, i + delta)))
    },
    [deck.length],
  )

  const sortCurrent = useCallback(
    async (verdict: 'known' | 'learning') => {
      if (!current) return
      setSorted((s) => ({ ...s, [current.id]: verdict }))
      await setKnown(id, current.id, verdict === 'known')
      go(1)
    },
    [current, go, id],
  )

  // The second tap of a double tap lands on the next card, unread.
  const lastTap = useRef(0)
  const tapVerdict = (verdict: 'known' | 'learning') => (e: MouseEvent) => {
    const doubled = e.detail > 1 && e.timeStamp - lastTap.current < DOUBLE_TAP_MS
    lastTap.current = e.timeStamp
    if (!doubled) void sortCurrent(verdict)
  }

  const restart = useCallback(
    (onlyMissed = false) => {
      if (onlyMissed) {
        const missed = Object.entries(sorted)
          .filter(([, verdict]) => verdict === 'learning')
          .map(([termId]) => termId)
        if (missed.length === 0) return
        setRestrictIds(missed)
        setStarredOnly(false)
      } else {
        setRestrictIds(null)
      }
      setSorted({})
      setIndex(0)
      setFlipped(false)
    },
    [sorted],
  )

  // Autoplay: reveal, then advance.
  useEffect(() => {
    if (!autoplay || finished || !current) return
    const timer = setTimeout(() => {
      if (flipped) go(1)
      else setFlipped(true)
    }, flipped ? 2600 : 2200)
    return () => clearTimeout(timer)
  }, [autoplay, flipped, current, finished, go])

  useKeyboard(
    {
    ArrowLeft: () => go(-1),
    ArrowRight: () => go(1),
    ' ': () => setFlipped((f) => !f),
    Enter: () => setFlipped((f) => !f),
    a: (e) => void (!e.repeat && sortCurrent('learning')),
    d: (e) => void (!e.repeat && sortCurrent('known')),
    s: readAloud,
    },
    !optionsOpen,
  )

  if (loading) return <ModeLoading />
  if (!set) return <NotFound />
  if (set.terms.length === 0) return <NotEnoughTerms setId={id} need={1} />

  return (
    <ModeChrome
      setId={id}
      title={t.modes.flashcards.label}
      subtitle={set.title}
      progress={{ value: Math.min(index, deck.length), max: deck.length }}
      onSettings={() => setOptionsOpen(true)}
      actions={
        <>
          {index > 0 && !finished && (
            <Button variant="ghost" size="sm" onClick={() => restart()}>
              {t.flashcards.startOver}
            </Button>
          )}
          {autoplay && (
            <IconButton label={t.flashcards.pause} active onClick={() => setAutoplay(false)}>
              <IconPause />
            </IconButton>
          )}
        </>
      }
    >
      <div className="mx-auto flex w-full max-w-[860px] flex-1 flex-col px-4 pb-10 sm:px-6">
        <div className="relative flex flex-1 items-center">
          <AnimatePresence mode="wait" custom={direction}>
            {finished ? (
              <motion.div
                key="done"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="w-full rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-8 py-14 text-center oq-shadow"
              >
                <h2 className="text-2xl font-bold">{t.flashcards.done}</h2>
                <p className="mt-3 text-[var(--oq-text-soft)]">
                  {tally.known + tally.learning > 0
                    ? t.flashcards.thisTime(t.flashcards.tally(tally.known, tally.learning))
                    : t.flashcards.reviewed(deck.length)}
                </p>
                <div className="mt-8 flex flex-wrap justify-center gap-3">
                  <Button onClick={() => restart()}>{t.flashcards.again}</Button>
                  {tally.learning > 0 && (
                    <Button variant="secondary" onClick={() => restart(true)}>
                      {t.flashcards.reviewMissed(tally.learning)}
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => navigate(`/set/${id}/learn`, { replace: true, state })}>
                    {t.flashcards.tryLearn}
                  </Button>
                </div>
              </motion.div>
            ) : (
              current && (
                <FlipCard
                  key={current.id}
                  label={`${flipped ? backName : frontName}: ${flipped ? backText : frontText}. ${
                    (promptSide === 'term') === flipped
                      ? t.flashcards.showTerm
                      : t.flashcards.showDefinition
                  }`}
                  direction={direction}
                  flipped={flipped}
                  onFlip={() => setFlipped((f) => !f)}
                  topLeft={
                    <IconButton
                      label={t.common.readAloud}
                      size="sm"
                      onClick={readAloud}
                    >
                      <IconSound width={18} height={18} />
                    </IconButton>
                  }
                  topRight={
                    <IconButton
                      label={current.starred ? t.common.unstar : t.common.star}
                      size="sm"
                      active={current.starred}
                      onClick={async () => {
                        await toggleStar(id, current.id)
                        await reloadSet()
                      }}
                    >
                      <IconStar width={18} height={18} filled={current.starred} />
                    </IconButton>
                  }
                  front={
                    <>
                      <span className="absolute top-6 text-[13px] font-semibold text-[var(--oq-text-soft)]">
                        {frontName}
                      </span>
                      <CardText lang={frontLang}>{frontText}</CardText>
                      <span className="absolute bottom-5 text-[13px] text-[var(--oq-text-faint)]">
                        {t.flashcards.flipHint}
                      </span>
                    </>
                  }
                  back={
                    <>
                      <span className="absolute top-6 text-[13px] font-semibold text-[var(--oq-text-soft)]">
                        {backName}
                      </span>
                      <CardText lang={backLang}>{backText}</CardText>
                    </>
                  }
                />
              )
            )}
          </AnimatePresence>
        </div>

        {!finished && (
          <div className="mx-auto mt-6 w-full max-w-md">
            <div className="flex gap-3">
              <Button
                variant="secondary"
                size="lg"
                className="flex-1 !px-3"
                icon={<IconClose className="text-coral-ink" />}
                onClick={tapVerdict('learning')}
              >
                {t.flashcards.notYet}
              </Button>
              <Button
                variant="secondary"
                size="lg"
                className="flex-1 !px-3"
                icon={<IconCheck className="text-mint-ink" />}
                onClick={tapVerdict('known')}
              >
                {t.flashcards.known}
              </Button>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <IconButton
                label={t.flashcards.previous}
                onClick={() => go(-1)}
                disabled={index === 0}
                className="!h-12 !w-12 border border-[var(--oq-line)]"
              >
                <IconArrowLeft />
              </IconButton>
              <span className="text-center text-sm">
                <span className="block font-bold tabular-nums">
                  {index + 1} / {deck.length}
                </span>
                {tally.known + tally.learning > 0 && (
                  <span className="text-[13px] text-[var(--oq-text-soft)]">
                    {t.flashcards.tally(tally.known, tally.learning)}
                  </span>
                )}
              </span>
              <IconButton
                label={t.flashcards.next}
                onClick={() => go(1)}
                className="!h-12 !w-12 border border-[var(--oq-line)]"
              >
                <IconArrowRight />
              </IconButton>
            </div>
            <p className="mt-4 text-center text-[13px] text-[var(--oq-text-soft)] pointer-coarse:hidden">
              {t.flashcards.keyHint}
            </p>
          </div>
        )}
      </div>

      <Modal open={optionsOpen} onClose={() => setOptionsOpen(false)} title={t.common.options}>
        <div className="divide-y divide-[var(--oq-line)]">
          <div className="pb-4">
            <p className="mb-2 text-sm font-semibold">{t.flashcards.frontSide}</p>
            <Segmented
              value={settings.promptSide}
              label={t.flashcards.frontSide}
              onChange={(promptSide) => void update({ promptSide })}
              options={[
                { value: 'term', label: t.common.term },
                { value: 'definition', label: t.common.definition },
              ]}
            />
          </div>
          <Toggle
            label={t.flashcards.shuffle}
            hint={t.flashcards.shuffleHint}
            checked={shuffled}
            onChange={(v) => {
              setShuffled(v)
              setSeed(Date.now() % 100000)
              setIndex(0)
            }}
          />
          {set.terms.some((term) => term.starred) && (
            <Toggle
              label={t.common.starredOnly}
              hint={t.flashcards.starredHint}
              checked={starredOnly}
              onChange={(v) => {
                setStarredOnly(v)
                setIndex(0)
              }}
            />
          )}
          <Toggle
            label={t.flashcards.autoplay}
            hint={t.flashcards.autoplayHint}
            checked={autoplay}
            onChange={setAutoplay}
          />
        </div>
      </Modal>
    </ModeChrome>
  )
}
