import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Reading } from '../components/study/Reading'
import { ModeChrome, ModeLoading } from '../components/study/ModeChrome'
import { CardText, FlipCard } from '../components/study/FlipCard'
import { WrittenAnswer } from '../components/study/WrittenAnswer'
import { ModeComplete } from '../components/study/RoundSummary'
import { Button, IconButton } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { Segmented } from '../components/ui/Toggle'
import { IconCheck, IconClose, IconSound } from '../components/ui/Icon'
import { useKeyboard } from '../hooks/useKeyboard'
import { t } from '../i18n/vi'
import { answerSide, askedOptions } from '../lib/buildTest'
import { getSettings } from '../lib/db'
import { grade, type Grade } from '../lib/grade'
import { spokenText } from '../lib/reading'
import { ignoreRepeatClick } from '../lib/repeatClick'
import { speak } from '../lib/tts'
import { DEFAULT_REVIEW_SIZE, type Progress, type PromptSide, type ReviewBy } from '../lib/types'
import { overrideAnswer, recordAnswer, setKnown } from '../store/progress'
import { loadReviewPlan, type DueCard, type ReviewPlan } from '../store/review'
import { useSettings } from '../store/useSettings'

const DOUBLE_TAP_MS = 300

interface QueueItem {
  card: DueCard
  retry: boolean
}

const cardKey = (card: DueCard) => `${card.set.id}:${card.term.id}`

export default function Review() {
  const navigate = useNavigate()
  const { settings, update } = useSettings()

  const [loading, setLoading] = useState(true)
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [sessionTotal, setSessionTotal] = useState(0)
  const [cursor, setCursor] = useState(0)
  const [typed, setTyped] = useState('')
  const [answered, setAnswered] = useState<{ grade: Grade } | null>(null)
  const [flipped, setFlipped] = useState(false)
  const [missed, setMissed] = useState<string[]>([])
  const [initialTomorrow, setInitialTomorrow] = useState(0)
  const [afterPlan, setAfterPlan] = useState<ReviewPlan | null>(null)
  const [optionsOpen, setOptionsOpen] = useState(false)

  /** Latest saved progress per card in this session, so overrides undo only the last answer. */
  const lastProgressRef = useRef<Map<string, Progress>>(new Map())
  /** Serialises DB writes so override and end-of-session plan reload never race recordAnswer. */
  const pendingSaveRef = useRef<Promise<unknown>>(Promise.resolve())
  const beforeThisAnswerRef = useRef<Progress | null>(null)
  const savingFlipRef = useRef(false)
  const advancingRef = useRef(false)
  const reloadingRef = useRef(false)
  const lastTapRef = useRef(0)

  /** One save after another. A failed one must not stop the answers after it from being kept. */
  const save = useCallback(<T,>(write: () => Promise<T>) => {
    const done = pendingSaveRef.current.catch(() => undefined).then(write)
    pendingSaveRef.current = done
    return done
  }, [])

  const beginSession = useCallback((plan: ReviewPlan, batchSize: number) => {
    const batch = plan.due.slice(0, batchSize)
    lastProgressRef.current = new Map()
    beforeThisAnswerRef.current = null
    setQueue(batch.map((card) => ({ card, retry: false })))
    setSessionTotal(batch.length)
    setCursor(0)
    setTyped('')
    setAnswered(null)
    setFlipped(false)
    setMissed([])
    setInitialTomorrow(plan.tomorrow)
    setAfterPlan(null)
  }, [])

  useEffect(() => {
    let alive = true
    void Promise.all([loadReviewPlan(), getSettings()]).then(([plan, stored]) => {
      if (!alive) return
      const batchSize =
        stored.reviewSize ?? useSettings.getState().settings.reviewSize ?? DEFAULT_REVIEW_SIZE
      beginSession(plan, batchSize)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [beginSession])

  const reviewMore = useCallback(async () => {
    if (reloadingRef.current) return
    reloadingRef.current = true
    ignoreRepeatClick()
    try {
      const [plan, stored] = await Promise.all([loadReviewPlan(), getSettings()])
      const batchSize =
        stored.reviewSize ?? useSettings.getState().settings.reviewSize ?? DEFAULT_REVIEW_SIZE
      beginSession(plan, batchSize)
    } finally {
      reloadingRef.current = false
    }
  }, [beginSession])

  const exit = useCallback(() => navigate('/', { replace: true }), [navigate])
  const size = settings.reviewSize ?? DEFAULT_REVIEW_SIZE
  // A typed answer on screen is finished as one, even if the way of asking was just changed.
  const reviewBy: ReviewBy = answered ? 'written' : (settings.reviewBy ?? 'written')
  const promptSide: PromptSide = settings.promptSide
  const current = queue[cursor]
  const finished = queue.length > 0 && cursor >= queue.length

  const promptText = current
    ? promptSide === 'term'
      ? current.card.term.term
      : current.card.term.definition
    : ''
  const expected = current
    ? promptSide === 'term'
      ? current.card.term.definition
      : current.card.term.term
    : ''
  const promptLang = current
    ? promptSide === 'term'
      ? current.card.set.termLang
      : current.card.set.defLang
    : undefined
  const answerLang = current
    ? promptSide === 'term'
      ? current.card.set.defLang
      : current.card.set.termLang
    : undefined
  const frontName = promptSide === 'term' ? t.common.term : t.common.definition
  const backName = promptSide === 'term' ? t.common.definition : t.common.term

  const submitWritten = useCallback(() => {
    if (!current || answered) return
    const { card } = current
    const result = grade(
      typed,
      expected,
      settings.typoTolerance,
      askedOptions(card.set, card.term, promptSide),
    )
    const key = cardKey(card)
    const right = result !== 'incorrect'
    setAnswered({ grade: result })

    void save(async () => {
      beforeThisAnswerRef.current = lastProgressRef.current.get(key) ?? card.progress
      const saved = await recordAnswer(card.set.id, card.term.id, right, 'recall')
      lastProgressRef.current.set(key, saved)
    })
  }, [answered, current, expected, promptSide, save, settings.typoTolerance, typed])

  const overrideWritten = useCallback(() => {
    if (!current || !answered || answered.grade === 'correct') return
    const { card } = current
    const key = cardKey(card)
    setAnswered({ grade: 'correct' })

    void save(async () => {
      const before = beforeThisAnswerRef.current ?? card.progress
      const saved = await overrideAnswer(card.set.id, card.term.id, before)
      lastProgressRef.current.set(key, saved)
    })
  }, [answered, current, save])

  const advanceWritten = useCallback(async () => {
    if (!current || !answered || advancingRef.current) return
    advancingRef.current = true
    try {
      const { card } = current
      const key = cardKey(card)
      const wasWrong = answered.grade === 'incorrect'
      const nextQueue = wasWrong ? [...queue, { card, retry: true }] : queue
      const nextCursor = cursor + 1

      if (wasWrong) {
        setMissed((prev) => (prev.includes(key) ? prev : [...prev, key]))
      }
      if (nextCursor >= nextQueue.length) {
        await pendingSaveRef.current
        setAfterPlan(await loadReviewPlan())
      }
      setQueue(nextQueue)
      setCursor(nextCursor)
      setAnswered(null)
      setTyped('')
      setFlipped(false)
    } finally {
      advancingRef.current = false
    }
  }, [answered, current, cursor, queue])

  const judgeFlip = useCallback(
    async (known: boolean) => {
      if (!current || !flipped || savingFlipRef.current) return
      savingFlipRef.current = true
      try {
        const { card } = current
        const key = cardKey(card)
        await save(async () => {
          const saved = await setKnown(card.set.id, card.term.id, known)
          lastProgressRef.current.set(key, saved)
        })

        const nextQueue = known ? queue : [...queue, { card, retry: true }]
        const nextCursor = cursor + 1
        if (!known) {
          setMissed((prev) => (prev.includes(key) ? prev : [...prev, key]))
        }
        if (nextCursor >= nextQueue.length) {
          setAfterPlan(await loadReviewPlan())
        }
        setQueue(nextQueue)
        setCursor(nextCursor)
        setFlipped(false)
        setAnswered(null)
        setTyped('')
      } finally {
        savingFlipRef.current = false
      }
    },
    [current, cursor, flipped, queue, save],
  )

  const tapVerdict = (known: boolean) => (e: MouseEvent) => {
    const doubled = e.detail > 1 && e.timeStamp - lastTapRef.current < DOUBLE_TAP_MS
    lastTapRef.current = e.timeStamp
    if (!doubled) {
      ignoreRepeatClick()
      void judgeFlip(known)
    }
  }

  const readAloudFlip = () => {
    if (!current) return
    const { set, term } = current.card
    const side = flipped ? answerSide(promptSide) : promptSide
    speak(spokenText(set, term, side), side === 'term' ? set.termLang : set.defLang)
  }

  useKeyboard(
    reviewBy === 'flip'
      ? {
          ' ': (e) => {
            if (!e.repeat && !finished && current) setFlipped((f) => !f)
          },
          Enter: () => {
            if (!finished && current) setFlipped((f) => !f)
          },
          a: (e) => {
            if (!e.repeat && flipped && !finished && current) void judgeFlip(false)
          },
          d: (e) => {
            if (!e.repeat && flipped && !finished && current) void judgeFlip(true)
          },
        }
      : {
          Enter: () => {
            if (answered && !finished && current) void advanceWritten()
          },
        },
    !optionsOpen,
  )

  if (loading) return <ModeLoading />

  const remaining = afterPlan?.due.length ?? 0
  const tomorrowCount = afterPlan?.tomorrow ?? 0
  const doneBody =
    t.review.doneBody(sessionTotal, missed.length) +
    (remaining > 0
      ? ` ${t.review.left(remaining)}`
      : tomorrowCount > 0
        ? ` ${t.review.tomorrow(tomorrowCount)}.`
        : '')

  const headerRow = current && (
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0 text-[13px] font-semibold text-[var(--oq-text-soft)] wrap-anywhere">
        {current.card.set.title}
      </p>
      <div className="flex shrink-0 items-center gap-2">
        {current.retry && (
          <span className="rounded-full bg-lemon-soft px-2.5 py-0.5 text-xs font-bold text-lemon-ink">
            {t.review.again}
          </span>
        )}
        <p className="text-[13px] font-semibold tabular-nums text-[var(--oq-text-soft)]">
          {t.review.position(cursor + 1, queue.length)}
        </p>
      </div>
    </div>
  )

  return (
    <ModeChrome
      title={t.review.title}
      progress={queue.length > 0 ? { value: cursor, max: queue.length } : undefined}
      onExit={exit}
      onSettings={() => setOptionsOpen(true)}
    >
      {queue.length === 0 ? (
        <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-center px-4 py-8 short:py-3 sm:px-6">
          <ModeComplete
            title={t.review.nothingToday}
            body={
              initialTomorrow > 0
                ? `${t.review.nothingTodayBody} ${t.review.tomorrow(initialTomorrow)}.`
                : t.review.nothingTodayBody
            }
            actions={<Button onClick={exit}>{t.review.toHome}</Button>}
          />
        </div>
      ) : finished ? (
        <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-center px-4 py-8 short:py-3 sm:px-6">
          <ModeComplete
            key="done"
            title={t.review.doneTitle}
            body={doneBody}
            actions={
              <>
                {remaining > 0 && (
                  <Button onClick={() => void reviewMore()}>
                    {t.review.more(Math.min(remaining, size))}
                  </Button>
                )}
                <Button variant={remaining > 0 ? 'secondary' : 'primary'} onClick={exit}>
                  {t.review.toHome}
                </Button>
              </>
            }
          />
        </div>
      ) : reviewBy === 'flip' ? (
        <div className="mx-auto flex w-full max-w-[860px] flex-1 flex-col px-4 pb-10 short:pb-4 sm:px-6">
          <div className="pt-4 pb-3 short:pt-2 short:pb-2">{headerRow}</div>
          <div className="relative flex flex-1 items-center">
            <AnimatePresence mode="wait">
              {current && (
                <FlipCard
                  key={`${cardKey(current.card)}-${cursor}`}
                  label={`${flipped ? backName : frontName}: ${flipped ? expected : promptText}. ${
                    (promptSide === 'term') === flipped
                      ? t.flashcards.showTerm
                      : t.flashcards.showDefinition
                  }`}
                  flipped={flipped}
                  onFlip={() => setFlipped((f) => !f)}
                  topLeft={
                    <IconButton label={t.common.readAloud} size="sm" onClick={readAloudFlip}>
                      <IconSound width={18} height={18} />
                    </IconButton>
                  }
                  front={
                    <>
                      <span className="absolute top-6 text-[13px] font-semibold text-[var(--oq-text-soft)]">
                        {frontName}
                      </span>
                      <span data-testid="prompt" lang={promptLang} className="contents">
                        <CardText lang={promptLang}>{promptText}</CardText>
                      </span>
                      <span className="absolute bottom-5 text-[13px] text-[var(--oq-text-faint)] short:hidden">
                        {t.flashcards.flipHint}
                      </span>
                    </>
                  }
                  back={
                    <>
                      <span className="absolute top-6 text-[13px] font-semibold text-[var(--oq-text-soft)]">
                        {backName}
                      </span>
                      <CardText lang={answerLang}>{expected}</CardText>
                      <Reading set={current.card.set} term={current.card.term} />
                    </>
                  }
                />
              )}
            </AnimatePresence>
          </div>
          <div className="mx-auto mt-6 flex w-full max-w-md justify-center gap-3 short:mt-3">
            {!flipped ? (
              <Button
                size="lg"
                block
                onClick={() => {
                  ignoreRepeatClick()
                  setFlipped(true)
                }}
              >
                {t.review.showAnswer}
              </Button>
            ) : (
              <>
                <Button
                  variant="secondary"
                  size="lg"
                  className="flex-1 !px-3"
                  icon={<IconClose className="text-coral-ink" />}
                  onClick={tapVerdict(false)}
                >
                  {t.flashcards.notYet}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  className="flex-1 !px-3"
                  icon={<IconCheck className="text-mint-ink" />}
                  onClick={tapVerdict(true)}
                >
                  {t.flashcards.known}
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-center px-4 py-8 short:py-3 sm:px-6">
          <AnimatePresence mode="wait">
            {current && (
              <motion.div
                key={`${cardKey(current.card)}-${cursor}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12, transition: { duration: 0.12 } }}
                transition={{ duration: 0.2 }}
              >
                {headerRow}

                <div className="mt-4 short:mt-2 flex min-h-[168px] short:min-h-0 flex-col justify-center rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-7 py-8 short:px-5 short:py-3 oq-shadow">
                  <div className="flex items-start justify-between gap-4">
                    <p
                      data-testid="prompt"
                      lang={promptLang}
                      className="min-w-0 text-xl font-semibold leading-snug wrap-anywhere sm:text-2xl"
                    >
                      {promptText}
                    </p>
                    <IconButton
                      label={t.common.readAloud}
                      size="sm"
                      onClick={() =>
                        speak(
                          spokenText(current.card.set, current.card.term, promptSide),
                          promptLang,
                        )
                      }
                    >
                      <IconSound width={18} height={18} />
                    </IconButton>
                  </div>
                </div>

                <div className="mt-6 short:mt-3">
                  <WrittenAnswer
                    autoFocusKey={`${cardKey(current.card)}-${cursor}-${promptSide}-${reviewBy}`}
                    value={typed}
                    onChange={setTyped}
                    lang={answerLang}
                    hint={t.common.pressEnter}
                    onSubmit={submitWritten}
                    result={answered ? { grade: answered.grade, expected } : undefined}
                    reading={<Reading set={current.card.set} term={current.card.term} />}
                    onOverride={overrideWritten}
                    onContinue={() => void advanceWritten()}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <Modal open={optionsOpen} onClose={() => setOptionsOpen(false)} title={t.common.options}>
        <div className="divide-y divide-[var(--oq-line)]">
          <div className="pb-4">
            <p className="mb-2 text-sm font-semibold">{t.review.howToAsk}</p>
            <Segmented
              value={settings.reviewBy ?? 'written'}
              label={t.review.howToAsk}
              onChange={(next) => {
                void update({ reviewBy: next })
                if (!answered) {
                  setTyped('')
                  setFlipped(false)
                }
              }}
              options={[
                { value: 'written', label: t.review.byWriting },
                { value: 'flip', label: t.review.byFlipping },
              ]}
            />
          </div>
          <div className="pt-4">
            <p className="mb-2 text-sm font-semibold">{t.common.answerWith}</p>
            <Segmented
              value={settings.promptSide === 'term' ? 'definition' : 'term'}
              label={t.common.answerWith}
              onChange={(answerWith) => {
                void update({ promptSide: answerWith === 'definition' ? 'term' : 'definition' })
                if (!answered) {
                  setTyped('')
                  setFlipped(false)
                }
              }}
              options={[
                { value: 'definition', label: t.common.definition },
                { value: 'term', label: t.common.term },
              ]}
            />
          </div>
        </div>
      </Modal>
    </ModeChrome>
  )
}
