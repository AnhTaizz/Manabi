import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import clsx from 'clsx'
import { Reading } from '../../components/study/Reading'
import { ModeChrome, ModeLoading, NotEnoughTerms } from '../../components/study/ModeChrome'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { ProgressRing } from '../../components/ui/Progress'
import { Segmented, Toggle } from '../../components/ui/Toggle'
import { IconCheck, IconClose } from '../../components/ui/Icon'
import { t } from '../../i18n/vi'
import NotFound from '../NotFound'
import { useExitStudy } from '../../hooks/useExitStudy'
import { useStudySet } from '../../hooks/useStudySet'
import { clearTest, countAnswered, hasOutdatedTest, readTest, writeTest } from '../../lib/testSession'
import { recordAnswer, recordModeStats } from '../../store/progress'
import { useSettings } from '../../store/useSettings'
import {
  DEFAULT_TEST_CONFIG,
  answerSide,
  buildTest,
  interchangeable,
  sideText,
  totalWeight,
  type QuestionType,
  type TestConfig,
  type TestQuestion,
} from '../../lib/buildTest'
import { answerOptions, grade } from '../../lib/grade'
import type { StudySet, Term } from '../../lib/types'

type Answers = Record<string, string>
/** Matching answers are keyed `${questionId}:${promptTermId}` -> answer term id. */
type Matches = Record<string, string>

interface Marked {
  correct: number
  total: number
  perQuestion: Map<string, boolean | Map<string, boolean>>
}

const TYPE_LABELS: Array<{ value: QuestionType; label: string }> = [
  { value: 'written', label: t.test.written },
  { value: 'choice', label: t.test.choice },
  { value: 'trueFalse', label: t.test.trueFalse },
  { value: 'matching', label: t.test.matching },
]

/**
 * Enter in a written answer moves on to the next question. Left to the browser
 * it submits the form, which handed in a whole test after the first word.
 */
function moveOnEnter(e: KeyboardEvent<HTMLFormElement>) {
  if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return
  if (e.nativeEvent.isComposing) return
  e.preventDefault()
  const form = e.currentTarget
  const cards = [...form.querySelectorAll('fieldset')]
  const next = cards[cards.indexOf(e.target.closest('fieldset')!) + 1]
  const target =
    next?.querySelector<HTMLElement>('input, select, button') ??
    form.querySelector<HTMLElement>('button[type="submit"]')
  target?.focus()
  target?.scrollIntoView?.({ block: 'center' })
}

export default function Test() {
  const { id = '' } = useParams()
  const { set, loading } = useStudySet(id)
  const { settings } = useSettings()

  const [config, setConfig] = useState<TestConfig>({
    ...DEFAULT_TEST_CONFIG,
    promptSide: settings.promptSide,
  })
  const [questions, setQuestions] = useState<TestQuestion[] | null>(null)
  const [answers, setAnswers] = useState<Answers>({})
  const [matches, setMatches] = useState<Matches>({})
  const [marked, setMarked] = useState<Marked | null>(null)
  const [asking, setAsking] = useState<'blanks' | 'exit' | 'options' | null>(null)

  const maxQuestions = Math.min(50, set?.terms.length ?? 0)
  const terms = set?.terms
  const leave = useExitStudy(id)

  // Going back, following a link or reloading leaves without a chance to ask,
  // so the test waits in this tab until it is handed in or given up.
  const [resumed, setResumed] = useState(false)
  const [outdated, setOutdated] = useState(false)
  const lookedForTest = useRef(false)
  useEffect(() => {
    if (!terms || lookedForTest.current) return
    lookedForTest.current = true
    const saved = readTest(id, terms)
    if (!saved) {
      if (hasOutdatedTest(id, terms)) {
        clearTest(id)
        // oxlint-disable-next-line react/set-state-in-effect
        setOutdated(true)
      }
      return
    }
    // Reading storage once the set has loaded; the ref keeps it to one run.
    // oxlint-disable-next-line react/set-state-in-effect
    setQuestions(saved.questions)
    setAnswers(saved.answers)
    setMatches(saved.matches)
    setResumed(true)
  }, [id, terms])

  useEffect(() => {
    if (!terms || !questions || marked) return
    if (Object.keys(answers).length + Object.keys(matches).length === 0) return
    writeTest(id, terms, { questions, answers, matches })
  }, [answers, id, marked, matches, questions, terms])

  const abandon = useCallback(() => {
    clearTest(id)
    setQuestions(null)
    setResumed(false)
  }, [id])

  // Each stage replaces the whole page. Without this the first question opened
  // wherever the setup screen had been scrolled to, with focus on nothing.
  const stageRef = useRef<HTMLDivElement>(null)
  const stage = !questions ? 'setup' : marked ? 'results' : 'questions'
  const shownStage = useRef(stage)
  useEffect(() => {
    if (shownStage.current === stage) return
    shownStage.current = stage
    window.scrollTo({ top: 0 })
    stageRef.current?.focus({ preventScroll: true })
  }, [stage])

  const begin = useCallback((next: TestQuestion[]) => {
    setQuestions(next)
    setAnswers({})
    setMatches({})
    setMarked(null)
    setResumed(false)
    setOutdated(false)
  }, [])

  const start = useCallback(() => {
    if (!set) return
    begin(buildTest(set.terms, { ...config, questionCount: Math.max(1, Math.min(config.questionCount, maxQuestions)) }))
  }, [begin, config, maxQuestions, set])

  const wrongTerms = questions && marked ? missedTerms(questions, marked) : []
  const retryWrong = () => {
    if (!set) return
    const retry = { ...config, starredOnly: false, questionCount: wrongTerms.length }
    begin(buildTest(wrongTerms, retry, Math.random, set.terms))
  }

  const submit = useCallback(async () => {
    if (!questions || !set) return
    setAsking(null)
    const perQuestion: Marked['perQuestion'] = new Map()
    let correct = 0

    for (const question of questions) {
      if (question.type === 'matching') {
        const results = new Map<string, boolean>()
        for (const pair of question.prompts) {
          const picked = question.answers.find((a) => a.id === matches[`${question.id}:${pair.id}`])
          const ok = picked !== undefined && interchangeable(picked, pair)
          results.set(pair.id, ok)
          if (ok) correct++
          await recordAnswer(id, pair.id, ok, 'recognition')
        }
        perQuestion.set(question.id, results)
        continue
      }

      const given = answers[question.id] ?? ''
      let ok: boolean
      if (question.type === 'trueFalse') ok = given === String(question.isTrue)
      else if (question.type === 'choice') ok = given === question.term.id
      else {
        const options = answerOptions(set, question.term, answerSide(question.promptSide))
        ok = grade(given, question.expected, settings.typoTolerance, options) !== 'incorrect'
      }

      perQuestion.set(question.id, ok)
      if (ok) correct++
      await recordAnswer(id, question.term.id, ok, question.type === 'written' ? 'recall' : 'recognition')
    }

    const total = totalWeight(questions)
    const score = total === 0 ? 0 : Math.round((correct / total) * 100)
    await recordModeStats(id, 'test', { score })
    clearTest(id)
    setMarked({ correct, total, perQuestion })
  }, [answers, id, matches, questions, set, settings.typoTolerance])

  if (loading) return <ModeLoading />
  if (!set) return <NotFound />
  if (set.terms.length < 2) return <NotEnoughTerms setId={id} need={2} />

  const answeredCount = questions ? countAnswered({ questions, answers, matches }) : 0
  const blanks = (questions?.length ?? 0) - answeredCount
  const inProgress = Boolean(questions) && !marked && answeredCount > 0

  return (
    <ModeChrome
      setId={id}
      title={t.modes.test.label}
      onExit={() => (inProgress ? setAsking('exit') : leave())}
      subtitle={set.title}
      progress={questions && !marked ? { value: answeredCount, max: questions.length } : undefined}
    >
      <div
        ref={stageRef}
        tabIndex={-1}
        className="mx-auto w-full max-w-[820px] flex-1 px-4 py-8 outline-none sm:px-6"
      >
        {!questions ? (
          <>
          {outdated && (
            <p role="status" className="mx-auto mb-5 max-w-lg rounded-lg bg-lemon-soft px-4 py-3 text-sm text-lemon-ink">
              {t.test.outdated}
            </p>
          )}
          <ConfigScreen
            config={config}
            maxQuestions={maxQuestions}
            hasStarred={set.terms.some((term) => term.starred)}
            onChange={setConfig}
            onStart={start}
          />
          </>
        ) : marked ? (
          <Results
            marked={marked}
            questions={questions}
            answers={answers}
            matches={matches}
            set={set}
            wrongCount={wrongTerms.length}
            onRetryWrong={retryWrong}
            onRetake={abandon}
            onBack={leave}
          />
        ) : (
          <form
            onKeyDown={moveOnEnter}
            onSubmit={(e) => {
              e.preventDefault()
              if (blanks > 0) setAsking('blanks')
              else void submit()
            }}
          >
            {resumed && (
              <p role="status" className="mb-5 rounded-lg bg-indigo-soft px-4 py-3 text-sm">
                {t.test.resumed}
              </p>
            )}
            <div className="space-y-5">
              {questions.map((question, index) => (
                <QuestionCard
                  key={question.id}
                  index={index}
                  question={question}
                  answers={answers}
                  matches={matches}
                  onAnswer={(value) => setAnswers((a) => ({ ...a, [question.id]: value }))}
                  onMatch={(promptId, answerId) =>
                    setMatches((m) => ({ ...m, [`${question.id}:${promptId}`]: answerId }))
                  }
                />
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--oq-line)] pt-6">
              <p className="text-sm text-[var(--oq-text-soft)]">
                {t.test.answered(answeredCount, questions.length)}
              </p>
              <div className="flex gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => (inProgress ? setAsking('options') : abandon())}
                >
                  {t.test.changeOptions}
                </Button>
                <Button type="submit" size="lg">
                  {t.test.submit}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>

      <Modal
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking === 'blanks' ? t.test.blankTitle : t.test.leaveTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAsking(null)}>
              {t.test.keepWorking}
            </Button>
            {asking === 'blanks' ? (
              <Button onClick={() => void submit()}>{t.test.submit}</Button>
            ) : (
              <Button
                variant="danger"
                onClick={() => {
                  setAsking(null)
                  abandon()
                  if (asking === 'exit') leave()
                }}
              >
                {t.test.leave}
              </Button>
            )}
          </>
        }
      >
        <p className="text-sm text-[var(--oq-text-soft)]">
          {asking === 'blanks' ? t.test.blankBody(blanks) : t.test.leaveBody(answeredCount)}
        </p>
      </Modal>
    </ModeChrome>
  )
}

function ConfigScreen({
  config,
  maxQuestions,
  hasStarred,
  onChange,
  onStart,
}: {
  config: TestConfig
  maxQuestions: number
  hasStarred: boolean
  onChange: (config: TestConfig) => void
  onStart: () => void
}) {
  const noTypes = !Object.values(config.types).some(Boolean)

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto max-w-lg rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-7 py-8 oq-shadow"
    >
      <h1 className="text-2xl font-bold">{t.test.setup}</h1>
      <p className="mt-1.5 text-sm text-[var(--oq-text-soft)]">
        {t.test.setupBody}
      </p>

      <div className="mt-7 space-y-6">
        <div>
          <p className="text-sm font-semibold">{t.test.count}</p>
          <div className="mt-2 flex items-center gap-4">
            <input
              type="range"
              min={1}
              max={Math.max(1, maxQuestions)}
              value={Math.min(config.questionCount, maxQuestions)}
              onChange={(e) => onChange({ ...config, questionCount: Number(e.target.value) })}
              className="flex-1 accent-indigo-oq"
              aria-label={t.test.countSlider}
            />
            <Input
              type="number"
              min={1}
              max={maxQuestions}
              value={Math.min(config.questionCount, maxQuestions)}
              onChange={(e) => onChange({ ...config, questionCount: Number(e.target.value) })}
              aria-label={t.test.count}
              className="!w-20 !py-2 text-center"
            />
          </div>
          <span className="mt-1 block text-xs text-[var(--oq-text-faint)]">
            {t.test.countAvailable(maxQuestions)}
          </span>
        </div>

        <fieldset>
          <legend className="text-sm font-semibold">{t.test.types}</legend>
          <div className="mt-2 divide-y divide-[var(--oq-line)]">
            {TYPE_LABELS.map((type) => (
              <Toggle
                key={type.value}
                label={type.label}
                checked={config.types[type.value]}
                onChange={(checked) =>
                  onChange({ ...config, types: { ...config.types, [type.value]: checked } })
                }
              />
            ))}
          </div>
          {noTypes && (
            <p role="alert" className="mt-2 text-xs font-semibold text-coral-ink">
              {t.test.needType}
            </p>
          )}
        </fieldset>

        <div>
          <p className="mb-2 text-sm font-semibold">{t.common.answerWith}</p>
          <Segmented
            value={config.promptSide === 'term' ? 'definition' : 'term'}
            label={t.common.answerWith}
            onChange={(answerWith) =>
              onChange({ ...config, promptSide: answerWith === 'definition' ? 'term' : 'definition' })
            }
            options={[
              { value: 'definition', label: t.common.definition },
              { value: 'term', label: t.common.term },
            ]}
          />
        </div>

        {hasStarred && (
          <Toggle
            label={t.common.starredOnly}
            checked={config.starredOnly}
            onChange={(starredOnly) => onChange({ ...config, starredOnly })}
          />
        )}
      </div>

      <Button size="lg" block className="mt-8" onClick={onStart} disabled={noTypes}>
        {t.test.start}
      </Button>
    </motion.div>
  )
}

function QuestionCard({
  index,
  question,
  answers,
  matches,
  onAnswer,
  onMatch,
}: {
  index: number
  question: TestQuestion
  answers: Answers
  matches: Matches
  onAnswer: (value: string) => void
  onMatch: (promptId: string, answerId: string) => void
}) {
  return (
    <motion.fieldset
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 8) * 0.03, duration: 0.2 }}
      className="rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-6 py-6 oq-shadow"
    >
      <legend className="px-1 text-[13px] font-semibold text-[var(--oq-text-soft)]">
        {t.test.question(index + 1)}
      </legend>

      {question.type === 'matching' ? (
        <>
          <p className="mb-4 text-sm font-semibold">{t.test.matchPrompt}</p>
          <div className="space-y-3">
            {question.prompts.map((prompt) => (
              <div key={prompt.id} className="grid items-center gap-3 sm:grid-cols-2">
                <span className="min-w-0 text-sm font-semibold wrap-anywhere">
                  {sideText(prompt, question.promptSide)}
                </span>
                <select
                  value={matches[`${question.id}:${prompt.id}`] ?? ''}
                  onChange={(e) => onMatch(prompt.id, e.target.value)}
                  aria-label={t.test.answerFor(sideText(prompt, question.promptSide))}
                  className="w-full min-w-0 rounded-lg border border-[var(--oq-line)] bg-[var(--oq-surface)] px-3 py-2.5 text-base pointer-fine:text-sm"
                >
                  <option value="">{t.test.choosePlaceholder}</option>
                  {question.answers.map((answer) => (
                    <option key={answer.id} value={answer.id}>
                      {sideText(answer, answerSide(question.promptSide))}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-lg font-semibold leading-snug wrap-anywhere">{question.prompt}</p>

          {question.type === 'written' && (
            <Input
              value={answers[question.id] ?? ''}
              onChange={(e) => onAnswer(e.target.value)}
              placeholder={t.common.typeAnswer}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label={t.test.answerN(index + 1)}
              className="mt-4"
            />
          )}

          {question.type === 'choice' && (
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {question.choices.map((choice) => {
                const picked = answers[question.id] === choice.id
                return (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => onAnswer(choice.id)}
                    aria-pressed={picked}
                    className={clsx(
                      'rounded-xl border-2 px-4 py-3 text-left text-base leading-snug transition-colors wrap-anywhere sm:text-[15px]',
                      picked
                        ? 'border-indigo-oq bg-indigo-soft'
                        : 'border-[var(--oq-line)] hover:border-indigo-oq',
                    )}
                  >
                    {sideText(choice, answerSide(question.promptSide))}
                  </button>
                )
              })}
            </div>
          )}

          {question.type === 'trueFalse' && (
            <>
              <p className="mt-3 rounded-lg bg-[var(--oq-bg)] px-4 py-3 text-base wrap-anywhere">
                {question.shown}
              </p>
              <p className="mt-3 text-sm text-[var(--oq-text-soft)]">{t.test.isThisRight}</p>
              <div className="mt-2 flex gap-3">
                {[
                  { value: 'true', label: t.test.true },
                  { value: 'false', label: t.test.false },
                ].map((option) => {
                  const picked = answers[question.id] === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => onAnswer(option.value)}
                      aria-pressed={picked}
                      className={clsx(
                        'flex-1 rounded-xl border-2 px-4 py-3 text-sm font-bold transition-colors',
                        picked
                          ? 'border-indigo-oq bg-indigo-soft'
                          : 'border-[var(--oq-line)] hover:border-indigo-oq',
                      )}
                    >
                      {option.label}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </>
      )}
    </motion.fieldset>
  )
}

/** Cards answered wrong or left blank, in the order they were asked. */
function missedTerms(questions: readonly TestQuestion[], marked: Marked): Term[] {
  return questions.flatMap((question) => {
    const result = marked.perQuestion.get(question.id)
    if (question.type !== 'matching') return result === true ? [] : [question.term]
    return question.prompts.filter((p) => !(result instanceof Map && result.get(p.id)))
  })
}

function Results({
  set,
  marked,
  questions,
  answers,
  matches,
  wrongCount,
  onRetryWrong,
  onRetake,
  onBack,
}: {
  marked: Marked
  questions: TestQuestion[]
  answers: Answers
  matches: Matches
  set: StudySet
  wrongCount: number
  onRetryWrong: () => void
  onRetake: () => void
  onBack: () => void
}) {
  const percent = marked.total === 0 ? 0 : Math.round((marked.correct / marked.total) * 100)
  const tone = percent >= 80 ? 'var(--color-mint)' : percent >= 50 ? 'var(--color-lemon)' : 'var(--color-coral)'

  return (
    <div>
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-8 py-10 text-center oq-shadow"
      >
        <h1 className="text-[13px] font-semibold text-[var(--oq-text-soft)]">
          {t.test.results}
        </h1>
        <div className="mt-6 flex justify-center">
          <ProgressRing value={percent} color={tone}>
            <div>
              <p className="text-3xl font-bold">{percent}%</p>
              <p className="text-xs font-semibold text-[var(--oq-text-faint)]">
                {t.test.correctCount(marked.correct, marked.total)}
              </p>
            </div>
          </ProgressRing>
        </div>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {wrongCount > 0 && <Button onClick={onRetryWrong}>{t.test.retryWrong(wrongCount)}</Button>}
          <Button variant={wrongCount > 0 ? 'secondary' : undefined} onClick={onRetake}>
            {t.test.retake}
          </Button>
          <Button variant="secondary" onClick={onBack}>
            {t.common.backToSet}
          </Button>
        </div>
      </motion.div>

      <h2 className="mt-10 mb-4 text-lg font-bold">{t.test.review}</h2>
      <div className="space-y-4">
        <AnimatePresence>
          {questions.map((question, index) => {
            const result = marked.perQuestion.get(question.id)

            if (question.type === 'matching' && result instanceof Map) {
              return (
                <ReviewCard key={question.id} index={index} ok={[...result.values()].every(Boolean)}>
                  <div className="mt-3 space-y-2">
                    {question.prompts.map((prompt) => {
                      const pickedId = matches[`${question.id}:${prompt.id}`]
                      const picked = question.answers.find((a) => a.id === pickedId)
                      const ok = result.get(prompt.id) ?? false
                      const side = answerSide(question.promptSide)
                      return (
                        <div key={prompt.id} className="text-sm">
                          <span className="font-semibold">
                            {sideText(prompt, question.promptSide)}
                          </span>
                          <span className={ok ? 'text-mint-ink' : 'text-coral-ink'}>
                            {' → '}
                            {picked ? sideText(picked, side) : t.test.noAnswer}
                          </span>
                          {!ok && (
                            <span className="text-[var(--oq-text-soft)]">
                              {t.test.correctIs(sideText(prompt, side))}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </ReviewCard>
              )
            }

            if (question.type === 'matching') return null
            const ok = result === true
            const given = answers[question.id] ?? ''
            const shownGiven =
              question.type === 'choice'
                ? (() => {
                    const picked = question.choices.find((c) => c.id === given)
                    return picked ? sideText(picked, answerSide(question.promptSide)) : t.test.noAnswer
                  })()
                : question.type === 'trueFalse'
                  ? given === ''
                    ? t.test.noAnswer
                    : given === 'true'
                      ? t.test.true
                      : t.test.false
                  : given || t.test.noAnswer

            return (
              <ReviewCard key={question.id} index={index} ok={ok}>
                <p className="mt-1 font-semibold">{question.prompt}</p>
                <Reading set={set} term={question.term} />
                {question.type === 'trueFalse' && (
                  <p className="mt-1 text-sm text-[var(--oq-text-soft)]">{question.shown}</p>
                )}
                <p className="mt-2 text-sm">
                  <span className="text-[var(--oq-text-faint)]">{t.test.youSaid}</span>
                  <span className={ok ? 'text-mint-ink' : 'text-coral-ink'}>
                    {shownGiven}
                  </span>
                </p>
                {!ok && (
                  <p className="mt-1 text-sm">
                    <span className="text-[var(--oq-text-faint)]">{t.test.correctLabel}</span>
                    <span className="font-semibold">
                      {question.type === 'trueFalse'
                        ? question.isTrue
                          ? t.test.true
                          : t.test.false
                        : question.expected}
                    </span>
                  </p>
                )}
              </ReviewCard>
            )
          })}
        </AnimatePresence>
      </div>
    </div>
  )
}

function ReviewCard({
  index,
  ok,
  children,
}: {
  index: number
  ok: boolean
  children: React.ReactNode
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 8) * 0.03 }}
      className={clsx(
        'rounded-xl border-l-4 border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-4',
        ok ? 'border-l-mint' : 'border-l-coral',
      )}
    >
      <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--oq-text-soft)]">
        <span
          className={clsx(
            'grid h-5 w-5 place-items-center rounded-full text-[var(--oq-surface)]',
            ok ? 'bg-mint-ink' : 'bg-coral-ink',
          )}
        >
          {ok ? <IconCheck width={12} height={12} /> : <IconClose width={12} height={12} />}
        </span>
        {t.test.question(index + 1)}
      </div>
      {children}
    </motion.div>
  )
}
