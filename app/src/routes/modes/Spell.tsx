import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import clsx from 'clsx'
import { ModeChrome, ModeLoading, NotEnoughTerms } from '../../components/study/ModeChrome'
import { Reading } from '../../components/study/Reading'
import { ModeComplete } from '../../components/study/RoundSummary'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Segmented, Toggle } from '../../components/ui/Toggle'
import { IconSound } from '../../components/ui/Icon'
import { t } from '../../i18n/vi'
import NotFound from '../NotFound'
import { useKeyboard } from '../../hooks/useKeyboard'
import { useExitStudy } from '../../hooks/useExitStudy'
import { useNoVoice } from '../../hooks/useNoVoice'
import { useStudySet } from '../../hooks/useStudySet'
import { recordAnswer } from '../../store/progress'
import { useSettings } from '../../store/useSettings'
import { answerOptions, diffChars, grade } from '../../lib/grade'
import { spokenText } from '../../lib/reading'
import { shuffle } from '../../lib/shuffle'
import { languageName, speak, ttsSupported } from '../../lib/tts'
import type { Term } from '../../lib/types'

type Phase = 'listening' | 'correct' | 'wrong'

export default function Spell() {
  const { id = '' } = useParams()
  const exit = useExitStudy(id)
  const { set, loading } = useStudySet(id)
  const { settings, update } = useSettings()

  const [queue, setQueue] = useState<Term[]>([])
  const [cursor, setCursor] = useState(0)
  const [typed, setTyped] = useState('')
  const [phase, setPhase] = useState<Phase>('listening')
  const [rate, setRate] = useState(1)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [correctCount, setCorrectCount] = useState(0)
  const [missed, setMissed] = useState<Term[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  const spellSide = settings.promptSide
  const current = queue[cursor]
  const answer = current ? (spellSide === 'term' ? current.term : current.definition) : ''
  const lang = set ? (spellSide === 'term' ? set.termLang : set.defLang) : 'en-US'
  const noVoice = useNoVoice(lang)
  const silent = noVoice || !ttsSupported()
  const finished = queue.length > 0 && cursor >= queue.length

  useEffect(() => {
    if (!set || queue.length > 0) return
    // Seeds the first round from data that only exists once the set loads.
    // oxlint-disable-next-line react/set-state-in-effect
    setQueue(shuffle(set.terms))
  }, [set, queue.length])

  const say = useCallback(() => {
    if (set && current) speak(spokenText(set, current, spellSide), lang, rate)
  }, [current, lang, rate, set, spellSide])

  // Read each new prompt automatically.
  useEffect(() => {
    if (phase !== 'listening' || !answer) return
    if (settings.ttsEnabled) say()
    inputRef.current?.focus()
  }, [answer, phase, say, settings.ttsEnabled])

  const diff = useMemo(() => diffChars(typed, answer, lang), [typed, answer, lang])

  const advance = useCallback(() => {
    setTyped('')
    setPhase('listening')
    setCursor((c) => c + 1)
  }, [])

  const submit = useCallback(async () => {
    if (!current || !set || phase !== 'listening') return
    const verdict = grade(typed, answer, false, {
      ...answerOptions(set, current, spellSide),
      kanjiOnly: settings.kanjiOnly,
    })
    if (verdict === 'correct') {
      setPhase('correct')
      setCorrectCount((n) => n + 1)
      await recordAnswer(id, current.id, true, 'play')
      setTimeout(advance, 850)
    } else {
      setPhase('wrong')
      setMissed((m) => (m.some((t) => t.id === current.id) ? m : [...m, current]))
      await recordAnswer(id, current.id, false, 'play')
    }
  }, [advance, answer, current, id, phase, set, settings.kanjiOnly, spellSide, typed])

  useKeyboard({ Enter: advance }, phase === 'wrong' && !optionsOpen)

  const restart = useCallback(
    (onlyMissed: boolean) => {
      const next = onlyMissed ? missed : shuffle(set?.terms ?? [])
      setQueue(next)
      setCursor(0)
      setTyped('')
      setPhase('listening')
      setCorrectCount(0)
      setMissed([])
    },
    [missed, set?.terms],
  )

  if (loading) return <ModeLoading />
  if (!set) return <NotFound />
  if (set.terms.length === 0) return <NotEnoughTerms setId={id} need={1} />

  return (
    <ModeChrome
      setId={id}
      title={t.modes.spell.label}
      subtitle={set.title}
      progress={{ value: Math.min(cursor, queue.length), max: queue.length }}
      onSettings={() => setOptionsOpen(true)}
    >
      <div className="mx-auto flex w-full max-w-[680px] flex-1 flex-col justify-center px-4 py-8 sm:px-6">
        {silent && (
          <p className="mb-6 rounded-lg bg-lemon-soft px-4 py-3 text-sm font-semibold text-lemon-ink">
            {noVoice ? t.spell.noVoice(languageName(lang)) : t.spell.noSpeech}
          </p>
        )}

        <AnimatePresence mode="wait">
          {finished ? (
            <ModeComplete
              key="done"
              title={missed.length === 0 ? t.spell.perfect : t.spell.finished}
              body={t.spell.score(correctCount, queue.length)}
              actions={
                <>
                  {missed.length > 0 && (
                    <Button onClick={() => restart(true)}>
                      {t.spell.practiseMissed(missed.length)}
                    </Button>
                  )}
                  <Button variant="secondary" onClick={() => restart(false)}>
                    {t.spell.startOver}
                  </Button>
                  <Button variant="ghost" onClick={exit}>
                    {t.common.backToSet}
                  </Button>
                </>
              }
            />
          ) : (
            current && (
              <motion.div
                key={`${current.id}-${cursor}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.18 }}
              >
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-semibold text-[var(--oq-text-soft)]">
                    {t.spell.prompt}
                  </p>
                  <p className="text-[13px] font-semibold text-[var(--oq-text-soft)]">
                    {t.common.position(cursor + 1, queue.length)}
                  </p>
                </div>

                <div className="mt-4 flex flex-col items-center rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-7 py-10 oq-shadow">
                  <button
                    type="button"
                    onClick={say}
                    aria-label={t.spell.replay}
                    className={clsx(
                      'grid h-20 w-20 place-items-center rounded-full bg-indigo-oq text-white transition-transform hover:scale-105',
                      phase === 'listening' && 'animate-pulse-ring',
                    )}
                  >
                    <IconSound width={32} height={32} />
                  </button>
                  <p className="mt-4 text-xs text-[var(--oq-text-faint)]">
                    {t.spell.replayHint}
                  </p>
                  {silent && (
                    <p lang={lang} className="mt-4 text-xl font-semibold wrap-anywhere">
                      {answer}
                    </p>
                  )}
                  <p
                    data-testid="spell-hint"
                    className="mt-4 max-w-full text-center text-sm text-[var(--oq-text-soft)] wrap-anywhere"
                  >
                    {spellSide === 'term' ? current.definition : current.term}
                  </p>
                </div>

                <div
                  className={clsx(
                    'mt-6 rounded-xl border-2 px-5 py-4 transition-colors',
                    phase === 'correct' && 'border-mint bg-mint-soft',
                    phase === 'wrong' && 'animate-shake border-coral bg-coral-soft',
                    phase === 'listening' && 'border-[var(--oq-line)] bg-[var(--oq-surface)]',
                  )}
                >
                  <label
                    htmlFor="spell-input"
                    className="block text-[13px] font-semibold text-[var(--oq-text-soft)]"
                  >
                    {t.spell.field}
                  </label>
                  {phase === 'wrong' ? (
                    <p className="mt-1 text-lg font-semibold tracking-wide">
                      {diff.map((d, i) => (
                        <span
                          key={i}
                          className={clsx(
                            d.ok ? '' : 'rounded bg-coral-ink px-0.5 text-[var(--oq-surface)]',
                          )}
                        >
                          {d.char}
                        </span>
                      ))}
                    </p>
                  ) : (
                    <input
                      id="spell-input"
                      ref={inputRef}
                      value={typed}
                      readOnly={phase !== 'listening'}
                      onChange={(e) => setTyped(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                        e.preventDefault()
                        void submit()
                      }}
                      lang={lang}
                      autoCapitalize="off"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      className="mt-1 w-full bg-transparent text-lg font-semibold outline-none placeholder:font-normal placeholder:text-[var(--oq-text-faint)]"
                      placeholder={t.spell.placeholder}
                    />
                  )}
                </div>

                {phase === 'wrong' && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-4"
                    role="status"
                  >
                    <p className="text-sm font-bold text-coral-ink">{t.spell.correctSpelling}</p>
                    <p lang={lang} className="mt-1 text-lg font-semibold">
                      {answer}
                    </p>
                    <Reading set={set} term={current} />
                    <Button autoFocus className="mt-4" onClick={advance}>
                      {t.common.continue}{' '}
                      <span aria-hidden className="ml-1 opacity-60">
                        ↵
                      </span>
                    </Button>
                  </motion.div>
                )}

                {phase === 'listening' && (
                  <div className="mt-4 flex items-center justify-between gap-4">
                    <span className="text-xs text-[var(--oq-text-faint)]">
                      {t.spell.pressEnter}
                    </span>
                    <Button onClick={() => void submit()} disabled={!typed.trim()}>
                      {t.spell.check}
                    </Button>
                  </div>
                )}
              </motion.div>
            )
          )}
        </AnimatePresence>
      </div>

      <Modal open={optionsOpen} onClose={() => setOptionsOpen(false)} title={t.spell.options}>
        <div className="divide-y divide-[var(--oq-line)]">
          <div className="pb-4">
            <p className="mb-2 text-sm font-semibold">{t.spell.side}</p>
            <Segmented
              value={settings.promptSide}
              label={t.spell.side}
              onChange={(promptSide) => void update({ promptSide })}
              options={[
                { value: 'term', label: t.common.term },
                { value: 'definition', label: t.common.definition },
              ]}
            />
          </div>
          <div className="py-4">
            <p className="mb-2 text-sm font-semibold">{t.spell.speed}</p>
            <Segmented
              value={String(rate)}
              label={t.spell.speed}
              onChange={(v) => setRate(Number(v))}
              options={[
                { value: '0.6', label: t.spell.slow },
                { value: '1', label: t.spell.normal },
                { value: '1.4', label: t.spell.fast },
              ]}
            />
          </div>
          <Toggle
            label={t.spell.autoRead}
            hint={t.spell.autoReadHint}
            checked={settings.ttsEnabled}
            onChange={(ttsEnabled) => void update({ ttsEnabled })}
          />
          {lang.startsWith('ja') && (
            <Toggle
              label={t.spell.kanjiOnly}
              hint={t.spell.kanjiOnlyHint}
              checked={settings.kanjiOnly === true}
              onChange={(kanjiOnly) => void update({ kanjiOnly })}
            />
          )}
        </div>
      </Modal>
    </ModeChrome>
  )
}
