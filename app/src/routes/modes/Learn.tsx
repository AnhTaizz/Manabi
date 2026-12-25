import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Reading } from '../../components/study/Reading'
import { ModeChrome, ModeLoading, NotEnoughTerms } from '../../components/study/ModeChrome'
import { ChoiceGrid } from '../../components/study/ChoiceGrid'
import { WrittenAnswer } from '../../components/study/WrittenAnswer'
import { ModeComplete, RoundSummary } from '../../components/study/RoundSummary'
import { Button, IconButton } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Segmented, Toggle } from '../../components/ui/Toggle'
import { IconSound, IconStar } from '../../components/ui/Icon'
import { spokenText } from '../../lib/reading'
import { t } from '../../i18n/vi'
import NotFound from '../NotFound'
import { useExitStudy } from '../../hooks/useExitStudy'
import { useStudySet } from '../../hooks/useStudySet'
import { useKeyboard } from '../../hooks/useKeyboard'
import { overrideAnswer, recordAnswer } from '../../store/progress'
import { toggleStar } from '../../store/sets'
import { useSettings } from '../../store/useSettings'
import { buildRound, questionKindForBox, tallyMastery } from '../../lib/scheduler'
import { answerSide, wrongChoices } from '../../lib/buildTest'
import { answerOptions, grade, type Grade } from '../../lib/grade'
import { shuffle } from '../../lib/shuffle'
import { speak } from '../../lib/tts'
import type { Progress, Term, TermId } from '../../lib/types'

const ROUND_SIZE = 7

interface Question {
  term: Term
  kind: 'choice' | 'written'
  choices: Term[]
}

interface Answered {
  grade: Grade
  pickedId?: string
}

function buildQuestions(
  round: Term[],
  allTerms: readonly Term[],
  progress: ReadonlyMap<TermId, Progress>,
  forceWritten: boolean,
): Question[] {
  return round.map((term) => {
    const box = progress.get(term.id)?.box ?? 0
    const wrong = wrongChoices(term, allTerms, 3)
    const kind = forceWritten || wrong.length === 0 ? 'written' : questionKindForBox(box)
    return { term, kind, choices: shuffle([term, ...wrong]) }
  })
}

export default function Learn() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { state } = useLocation()
  const exit = useExitStudy(id)
  const { set, progress, loading, reloadProgress, reloadSet } = useStudySet(id)
  const { settings, update } = useSettings()

  const [round, setRound] = useState(1)
  const [questions, setQuestions] = useState<Question[]>([])
  const [cursor, setCursor] = useState(0)
  const [typed, setTyped] = useState('')
  const [answered, setAnswered] = useState<Answered | null>(null)
  const [showSummary, setShowSummary] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [forceWritten, setForceWritten] = useState(false)
  const [starredOnly, setStarredOnly] = useState(false)
  const lastTermId = useRef<TermId | undefined>(undefined)

  const pool = useMemo(() => {
    const terms = set?.terms ?? []
    if (!starredOnly) return terms
    const starred = terms.filter((t) => t.starred)
    return starred.length >= 4 ? starred : terms
  }, [set?.terms, starredOnly])

  const mastery = useMemo(() => tallyMastery(pool, progress), [pool, progress])
  const question = questions[cursor]
  const promptSide = settings.promptSide
  const promptText = question
    ? promptSide === 'term'
      ? question.term.term
      : question.term.definition
    : ''
  const expected = question
    ? promptSide === 'term'
      ? question.term.definition
      : question.term.term
    : ''

  const startRound = useCallback(() => {
    if (pool.length === 0) return
    const next = buildRound(pool, progress, {
      size: ROUND_SIZE,
      lastTermId: lastTermId.current,
    })
    setQuestions(buildQuestions(next, pool, progress, forceWritten))
    setCursor(0)
    setTyped('')
    setAnswered(null)
    setShowSummary(false)
  }, [pool, progress, forceWritten])

  // Kick off the first round once the set has loaded.
  useEffect(() => {
    if (loading || questions.length > 0 || showSummary || mastery.remaining === 0) return
    startRound()
  }, [loading, questions.length, showSummary, mastery.remaining, startRound])

  const commit = useCallback(
    async (result: Grade, pickedId?: string) => {
      if (!question) return
      setAnswered({ grade: result, pickedId })
      lastTermId.current = question.term.id
      await recordAnswer(id, question.term.id, result !== 'incorrect', pickedId ? 'recognition' : 'recall')
    },
    [id, question],
  )

  const advance = useCallback(async () => {
    setAnswered(null)
    setTyped('')
    if (cursor + 1 < questions.length) {
      setCursor((c) => c + 1)
      return
    }
    await reloadProgress()
    setQuestions([])
    setShowSummary(true)
  }, [cursor, questions.length, reloadProgress])

  const override = useCallback(async () => {
    if (!question) return
    // `progress` is the state as of the start of the round, and a term is
    // served at most once per round, so this is the pre-answer row.
    await overrideAnswer(id, question.term.id, progress.get(question.term.id))
    setAnswered({ grade: 'correct' })
  }, [id, progress, question])

  useKeyboard({
    '1': () => question?.kind === 'choice' && !answered && pick(0),
    '2': () => question?.kind === 'choice' && !answered && pick(1),
    '3': () => question?.kind === 'choice' && !answered && pick(2),
    '4': () => question?.kind === 'choice' && !answered && pick(3),
    Enter: () => answered && void advance(),
  }, !optionsOpen)

  function pick(optionIndex: number) {
    const choice = question?.choices[optionIndex]
    if (!choice || !question) return
    void commit(choice.id === question.term.id ? 'correct' : 'incorrect', choice.id)
  }

  if (loading) return <ModeLoading />
  if (!set) return <NotFound />
  if (set.terms.length < 4) return <NotEnoughTerms setId={id} need={4} />

  const done = mastery.remaining === 0 && mastery.total > 0

  return (
    <ModeChrome
      setId={id}
      title={t.modes.learn.label}
      subtitle={set.title}
      progress={{ value: mastery.mastered, max: mastery.total }}
      onSettings={() => setOptionsOpen(true)}
      actions={
        question && (
          <IconButton
            label={question.term.starred ? t.common.unstar : t.common.star}
            active={question.term.starred}
            onClick={async () => {
              await toggleStar(id, question.term.id)
              await reloadSet()
            }}
          >
            <IconStar filled={question.term.starred} />
          </IconButton>
        )
      }
    >
      <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-center px-4 py-8 sm:px-6">
        <AnimatePresence mode="wait">
          {done ? (
            <ModeComplete
              key="done"
              title={t.learn.doneTitle}
              body={t.learn.doneBody(mastery.total)}
              actions={
                <>
                  <Button onClick={() => navigate(`/set/${id}/test`, { replace: true, state })}>
                    {t.study.takeTest}
                  </Button>
                  <Button variant="secondary" onClick={exit}>
                    {t.common.backToSet}
                  </Button>
                </>
              }
            />
          ) : showSummary ? (
            <RoundSummary
              key={`summary-${round}`}
              tally={mastery}
              round={round}
              onContinue={() => {
                setRound((r) => r + 1)
                setShowSummary(false)
              }}
            />
          ) : (
            question && (
              <motion.div
                key={`${question.term.id}-${cursor}-${round}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
              >
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-semibold text-[var(--oq-text-soft)]">
                    {question.kind === 'choice' ? t.study.choose : t.study.write}
                  </p>
                  <p className="text-[13px] font-semibold text-[var(--oq-text-soft)]">
                    {t.common.position(cursor + 1, questions.length)}
                  </p>
                </div>

                <div className="mt-4 flex min-h-[168px] flex-col justify-center rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-7 py-8 oq-shadow">
                  <div className="flex items-start justify-between gap-4">
                    <p
                      data-testid="prompt"
                      lang={promptSide === 'term' ? set.termLang : set.defLang}
                      className="min-w-0 text-xl font-semibold leading-snug wrap-anywhere sm:text-2xl"
                    >
                      {promptText}
                    </p>
                    <IconButton
                      label={t.common.readAloud}
                      size="sm"
                      onClick={() =>
                        speak(
                          spokenText(set, question.term, promptSide),
                          promptSide === 'term' ? set.termLang : set.defLang,
                        )
                      }
                    >
                      <IconSound width={18} height={18} />
                    </IconButton>
                  </div>
                </div>

                <div className="mt-6">
                  {question.kind === 'choice' ? (
                    <>
                      <ChoiceGrid
                        choices={question.choices}
                        lang={promptSide === 'term' ? set.defLang : set.termLang}
                        side={promptSide === 'term' ? 'definition' : 'term'}
                        state={{
                          pickedId: answered?.pickedId,
                          correctId: answered ? question.term.id : undefined,
                        }}
                        onPick={(choice) =>
                          void commit(
                            choice.id === question.term.id ? 'correct' : 'incorrect',
                            choice.id,
                          )
                        }
                      />
                      {answered && (
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          className="mt-5 flex items-center justify-between gap-4"
                        >
                          <div role="status" className="min-w-0">
                          <p
                            className={
                              'font-bold ' +
                              (answered.grade === 'correct' ? 'text-mint-ink' : 'text-coral-ink')
                            }
                          >
                            {answered.grade === 'correct' ? t.common.correct : t.common.incorrect}
                          </p>
                          <Reading set={set} term={question.term} />
                          </div>
                          <Button autoFocus onClick={() => void advance()}>
                            {t.common.continue}{' '}
                            <span aria-hidden className="ml-1 opacity-60">
                              ↵
                            </span>
                          </Button>
                        </motion.div>
                      )}
                    </>
                  ) : (
                    <WrittenAnswer
                      autoFocusKey={`${question.term.id}-${cursor}`}
                      value={typed}
                      onChange={setTyped}
                      lang={promptSide === 'term' ? set.defLang : set.termLang}
                      hint={t.common.pressEnter}
                      onSubmit={() =>
                        void commit(
                          grade(
                            typed,
                            expected,
                            settings.typoTolerance,
                            answerOptions(set, question.term, answerSide(promptSide)),
                          ),
                        )
                      }
                      result={answered ? { grade: answered.grade, expected } : undefined}
                      reading={<Reading set={set} term={question.term} />}
                      onOverride={() => void override()}
                      onContinue={() => void advance()}
                    />
                  )}
                </div>
              </motion.div>
            )
          )}
        </AnimatePresence>
      </div>

      <Modal open={optionsOpen} onClose={() => setOptionsOpen(false)} title={t.learn.options}>
        <div className="divide-y divide-[var(--oq-line)]">
          <div className="pb-4">
            <p className="mb-2 text-sm font-semibold">{t.common.answerWith}</p>
            <Segmented
              value={settings.promptSide === 'term' ? 'definition' : 'term'}
              label={t.common.answerWith}
              onChange={(answerWith) =>
                void update({ promptSide: answerWith === 'definition' ? 'term' : 'definition' })
              }
              options={[
                { value: 'definition', label: t.common.definition },
                { value: 'term', label: t.common.term },
              ]}
            />
          </div>
          <Toggle
            label={t.learn.writtenOnly}
            hint={t.learn.writtenOnlyHint}
            checked={forceWritten}
            onChange={(v) => {
              setForceWritten(v)
              setQuestions([])
            }}
          />
          {set.terms.filter((term) => term.starred).length >= 4 && (
            <Toggle
              label={t.common.starredOnly}
              checked={starredOnly}
              onChange={(v) => {
                setStarredOnly(v)
                setQuestions([])
              }}
            />
          )}
          <Toggle
            label={t.common.forgiveTypos}
            hint={t.common.forgiveTyposHint}
            checked={settings.typoTolerance}
            onChange={(typoTolerance) => void update({ typoTolerance })}
          />
        </div>
      </Modal>
    </ModeChrome>
  )
}
