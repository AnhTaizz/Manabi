import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ModeChrome, ModeLoading } from '../../components/study/ModeChrome'
import { MathText } from '../../components/MathText'
import { Button, ButtonLink } from '../../components/ui/Button'
import { NumberInput } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Toggle } from '../../components/ui/Toggle'
import NotFound from '../NotFound'
import { useAsync } from '../../hooks/useAsync'
import { useSessionSaver } from '../../hooks/useSessionSaver'
import { t } from '../../i18n/vi'
import { getQuestionBank, listBankProgress, listBankQuestions } from '../../store/questionBanks'
import {
  ActiveSessionError,
  SessionConflictError,
  SessionGoneError,
  abandonExamSession,
  createExamSession,
  getActiveSessionForBank,
  getExamSession,
  isPastDeadline,
  submitExamSession,
  subscribeSessionSync,
} from '../../store/examSessions'
import { countAnswered, selectExamQuestions, type ExamScope } from '../../lib/examEngine'
import type { ExamSession } from '../../lib/questionSchema'

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function MockExam() {
  const { id = '' } = useParams()
  const navigate = useNavigate()

  const { value: bank, loading } = useAsync(() => getQuestionBank(id), [id])
  const { value: questions = [] } = useAsync(() => listBankQuestions(id), [id])
  const { value: progress = new Map() } = useAsync(() => listBankProgress(id), [id])

  const [checkedExisting, setCheckedExisting] = useState(false)
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false)
  const [pendingActive, setPendingActive] = useState<ExamSession | null>(null)
  const palettePushedRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const autoSubmittedRef = useRef(false)
  const retryCountRef = useRef(0)
  const questionTopRef = useRef<HTMLDivElement>(null)

  // Setup state
  const [scope, setScope] = useState<ExamScope>('all')
  const [rangeStart, setRangeStart] = useState(1)
  const [rangeEnd, setRangeEnd] = useState(50)
  const [chapter, setChapter] = useState('')
  const [count, setCount] = useState(0)
  const [durationMinutes, setDurationMinutes] = useState(30)
  const [shuffleQuestions, setShuffleQuestions] = useState(false)
  const [shuffleOptions, setShuffleOptions] = useState(false)
  const [setupError, setSetupError] = useState('')
  const [excludedNotice, setExcludedNotice] = useState(0)

  const doSubmitRef = useRef<(sessionId: string, opts?: { merge?: boolean }) => Promise<void>>(
    async () => {},
  )

  const {
    session,
    latestRef,
    mountedRef,
    conflictRemote,
    setConflictRemote,
    submittedElsewhere,
    setSubmittedElsewhere,
    sessionGone,
    setSessionGone,
    saveError,
    resetSession,
    persist,
    retrySave,
    waitForIdle,
  } = useSessionSaver({
    onExpired: (expiredSession) => {
      if (!autoSubmittedRef.current) {
        autoSubmittedRef.current = true
        void doSubmitRef.current(expiredSession.id, { merge: true })
      }
    },
  })

  const chapters = useMemo(() => {
    const s = new Set<string>()
    for (const q of questions) if (q.chapter) s.add(q.chapter)
    return [...s]
  }, [questions])

  const doSubmit = useCallback(
    async (sessionId: string, opts?: { merge?: boolean }) => {
      if (submitting) {
        // Let the timer ask again: the submit in progress may still end in a conflict.
        autoSubmittedRef.current = false
        return
      }
      setSubmitting(true)
      setConfirmSubmit(false)
      setSubmitError('')
      try {
        await waitForIdle()
        const local = latestRef.current ?? undefined
        const attempt = await submitExamSession(sessionId, {
          local,
          merge: opts?.merge,
        })
        if (mountedRef.current) {
          navigate(`/bank/${id}/result/${attempt.id}`, { replace: true })
        }
      } catch (err) {
        if (!mountedRef.current) return
        if (err instanceof SessionConflictError) {
          setConflictRemote(err.remote)
        } else if (err instanceof SessionGoneError) {
          setSessionGone(true)
        } else {
          setSubmitError(opts?.merge ? t.exam.autoSubmitFailed : t.exam.submitFailed)
          if (opts?.merge && retryCountRef.current < 3) {
            retryCountRef.current += 1
            const delay = 1000 * 2 ** (retryCountRef.current - 1)
            window.setTimeout(() => {
              if (!mountedRef.current) return
              autoSubmittedRef.current = false
              void doSubmitRef.current(sessionId, { merge: true })
            }, delay)
          } else {
            autoSubmittedRef.current = false
          }
        }
      } finally {
        if (mountedRef.current) setSubmitting(false)
      }
    },
    [submitting, waitForIdle, latestRef, mountedRef, navigate, id, setConflictRemote, setSessionGone],
  )
  useEffect(() => {
    doSubmitRef.current = doSubmit
  }, [doSubmit])

  useEffect(() => {
    if (!id || checkedExisting) return
    void getActiveSessionForBank(id, 'exam').then((found) => {
      if (found) {
        resetSession(found)
        setNowMs(Date.now())
      }
      setCheckedExisting(true)
    })
  }, [id, checkedExisting, resetSession])

  // Absolute deadline timer + visibilitychange sync + auto-submit on expiry
  useEffect(() => {
    if (!session?.deadlineAt) return
    const deadline = session.deadlineAt
    const sessionId = session.id
    const tick = () => {
      const currentNow = Date.now()
      setNowMs(currentNow)
      if (deadline - currentNow <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true
        void doSubmitRef.current(sessionId, { merge: true })
      }
    }
    // Check immediately in case the session was reopened after the deadline.
    tick()
    const exactTimeout = window.setTimeout(tick, Math.max(0, deadline - Date.now()))
    const timer = window.setInterval(tick, 500)
    const onVis = () => tick()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearTimeout(exactTimeout)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [session?.deadlineAt, session?.id])

  const maxDurationMs = session?.durationMinutes ? session.durationMinutes * 60_000 : null
  const remainingMs = session?.deadlineAt
    ? Math.max(
        0,
        maxDurationMs !== null
          ? Math.min(maxDurationMs, session.deadlineAt - nowMs)
          : session.deadlineAt - nowMs,
      )
    : null

  // Multi-tab sync
  const sessionId = session?.id
  useEffect(() => {
    if (!sessionId) return
    return subscribeSessionSync(sessionId, () => {
      void getExamSession(sessionId).then((remote) => {
        if (!mountedRef.current) return
        if (!remote) {
          setSessionGone(true)
        } else if (remote.status === 'submitted') {
          setSubmittedElsewhere(remote)
          setConflictRemote(null)
        } else if (latestRef.current && remote.revision > latestRef.current.revision) {
          setConflictRemote(remote)
        }
      })
    })
  }, [sessionId, latestRef, mountedRef, setConflictRemote, setSessionGone, setSubmittedElsewhere])

  const start = async (replace = false) => {
    if (!bank) return
    setSetupError('')
    if (scope === 'chapter' && !chapter) {
      setSetupError(t.exam.selectChapterError)
      return
    }
    const { snapshots, excludedUngradableCount } = selectExamQuestions(questions, progress, {
      scope,
      rangeStart,
      rangeEnd,
      chapter,
      count: count > 0 ? count : undefined,
      shuffleQuestions,
      shuffleOptions,
    })
    if (snapshots.length === 0) {
      setSetupError('Không có câu hỏi hợp lệ nào khớp phạm vi đã chọn.')
      return
    }
    autoSubmittedRef.current = false
    retryCountRef.current = 0
    try {
      const created = await createExamSession(
        {
          bank,
          mode: 'exam',
          questions: snapshots,
          showExplanation: false,
          durationMinutes: durationMinutes > 0 ? durationMinutes : null,
        },
        { replace },
      )
      setPendingActive(null)
      setNowMs(created.startedAt)
      setExcludedNotice(excludedUngradableCount)
      resetSession(created)
    } catch (err) {
      if (err instanceof ActiveSessionError) {
        setPendingActive(err.active)
      } else {
        setSetupError(err instanceof Error ? err.message : 'Không thể bắt đầu bài thi thử.')
      }
    }
  }

  // Close mobile question sheet on browser Back before leaving the exam.
  useEffect(() => {
    if (!mobilePaletteOpen) return
    window.history.pushState({ manabiPalette: true }, '')
    palettePushedRef.current = true
    const onPop = () => {
      palettePushedRef.current = false
      setMobilePaletteOpen(false)
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
    }
  }, [mobilePaletteOpen])

  const closeMobilePalette = useCallback(() => {
    setMobilePaletteOpen(false)
    if (palettePushedRef.current) {
      palettePushedRef.current = false
      window.history.back()
    }
  }, [])

  if (loading || !checkedExisting) return <ModeLoading />
  if (!bank) return <NotFound />

  const isExpired = session ? isPastDeadline(session, nowMs) : false
  const locked = Boolean(submittedElsewhere || sessionGone || isExpired)
  const current = session?.questions[session.currentIndex]
  const selected = current ? (session!.answers[current.questionId] ?? []) : []
  const isFlagged = current ? session!.flaggedIds.includes(current.questionId) : false
  const answeredCount = session ? countAnswered(session) : 0
  const unansweredCount = session ? session.questions.length - answeredCount : 0
  const isTimeLow =
    remainingMs !== null &&
    session?.durationMinutes &&
    remainingMs > 0 &&
    remainingMs <= Math.min(5 * 60_000, session.durationMinutes * 60_000 * 0.2)

  const jumpToQuestion = (idx: number, fromMobileSheet = false) => {
    const cur = latestRef.current
    if (!cur || locked) return
    persist({ ...cur, currentIndex: idx })
    if (fromMobileSheet) closeMobilePalette()
    questionTopRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  return (
    <ModeChrome
      setId={id}
      title={t.banks.mockExam}
      subtitle={bank.title}
      onExit={() => navigate(`/bank/${id}`)}
      progress={
        session ? { value: answeredCount, max: session.questions.length } : undefined
      }
      actions={
        session && (
          <div className="flex items-center gap-2">
            {remainingMs !== null && (
              <span
                role="timer"
                className={
                  'rounded-lg px-2.5 py-1 text-sm font-bold tabular-nums ' +
                  (isTimeLow || isExpired
                    ? 'bg-coral-soft text-coral-ink'
                    : 'bg-[var(--oq-surface)] text-[var(--oq-text)]')
                }
              >
                {formatClock(remainingMs)}
              </span>
            )}
            <Button size="sm" disabled={submitting || Boolean(submittedElsewhere || sessionGone)} onClick={() => setConfirmSubmit(true)}>
              {t.exam.submit}
            </Button>
          </div>
        )
      }
    >
      <div className="mx-auto w-full max-w-[960px] flex-1 px-4 py-6 sm:px-6">
        {!session ? (
          <div className="mx-auto max-w-2xl rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-6">
            <h1 className="text-xl font-bold">{t.exam.setupTitle('exam')}</h1>
            {setupError && (
              <p role="alert" className="mt-3 rounded-lg bg-coral-soft px-3 py-2 text-sm font-semibold text-coral-ink">
                {setupError}
              </p>
            )}
            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="exam-scope" className="mb-1.5 block text-sm font-semibold">{t.exam.scope}</label>
                <select
                  id="exam-scope"
                  aria-label={t.exam.scope}
                  value={scope}
                  onChange={(e) => setScope(e.target.value as ExamScope)}
                  className="w-full rounded-lg border border-[var(--oq-line)] bg-[var(--oq-surface)] px-3 py-2.5 text-sm font-semibold"
                >
                  <option value="all">{t.exam.scopeAll} ({questions.length})</option>
                  <option value="range">{t.exam.scopeRange}</option>
                  {chapters.length > 0 && <option value="chapter">{t.exam.scopeChapter}</option>}
                  <option value="wrong">{t.exam.scopeWrong}</option>
                  <option value="flagged">{t.exam.scopeFlagged}</option>
                </select>
              </div>

              {scope === 'range' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="exam-range-start" className="mb-1 block text-xs font-semibold">{t.exam.rangeFrom}</label>
                    <NumberInput
                      id="exam-range-start"
                      min={1}
                      max={questions.length}
                      value={rangeStart}
                      emptyValue={1}
                      onValueChange={setRangeStart}
                    />
                  </div>
                  <div>
                    <label htmlFor="exam-range-end" className="mb-1 block text-xs font-semibold">{t.exam.rangeTo}</label>
                    <NumberInput
                      id="exam-range-end"
                      min={1}
                      max={questions.length}
                      value={rangeEnd}
                      emptyValue={questions.length}
                      onValueChange={setRangeEnd}
                    />
                  </div>
                </div>
              )}

              {scope === 'chapter' && (
                <div>
                  <label htmlFor="exam-chapter" className="mb-1 block text-xs font-semibold">Chọn chương</label>
                  <select
                    id="exam-chapter"
                    aria-label="Chọn chương"
                    value={chapter}
                    onChange={(e) => setChapter(e.target.value)}
                    className="w-full rounded-lg border border-[var(--oq-line)] bg-[var(--oq-surface)] px-3 py-2 text-sm"
                  >
                    <option value="">— Chọn chương —</option>
                    {chapters.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="exam-count" className="mb-1 block text-sm font-semibold">
                    {t.exam.questionCount} (0 = tất cả)
                  </label>
                  <NumberInput
                    id="exam-count"
                    min={0}
                    max={questions.length}
                    value={count}
                    emptyValue={0}
                    onValueChange={setCount}
                  />
                </div>
                <div>
                  <label htmlFor="exam-duration" className="mb-1 block text-sm font-semibold">
                    {t.exam.timeLimit} (0 = {t.exam.noTimeLimit})
                  </label>
                  <NumberInput
                    id="exam-duration"
                    min={0}
                    max={300}
                    value={durationMinutes}
                    emptyValue={0}
                    onValueChange={setDurationMinutes}
                  />
                </div>
              </div>

              <div className="divide-y divide-[var(--oq-line)]">
                <Toggle
                  label={t.exam.shuffleQuestions}
                  checked={shuffleQuestions}
                  onChange={setShuffleQuestions}
                />
                <Toggle
                  label={t.exam.shuffleOptions}
                  hint={t.exam.shuffleOptionsHint}
                  checked={shuffleOptions}
                  onChange={setShuffleOptions}
                />
              </div>

              <Button size="lg" className="w-full" onClick={() => void start(false)}>
                {t.exam.startExam}
              </Button>
            </div>
          </div>
        ) : (
          current && (
            <div ref={questionTopRef} className="grid gap-6 lg:grid-cols-[1fr_240px]">
              <div className="min-w-0 space-y-4">
                {isTimeLow && (
                  <p role="alert" className="rounded-xl bg-coral-soft px-4 py-2.5 text-sm font-bold text-coral-ink">
                    {t.exam.timeLow} ({formatClock(remainingMs!)})
                  </p>
                )}

                {excludedNotice > 0 && session.currentIndex === 0 && (
                  <p role="status" className="rounded-xl bg-lemon-soft px-4 py-2.5 text-sm font-semibold text-lemon-ink">
                    {t.exam.ungradableExcluded(excludedNotice)}
                  </p>
                )}

                {submitError && (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-coral-soft px-4 py-3 text-sm font-semibold text-coral-ink">
                    <span>{submitError}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={submitting}
                      onClick={() => void doSubmit(session.id, { merge: isExpired })}
                    >
                      {t.exam.retrySubmit}
                    </Button>
                  </div>
                )}

                {submittedElsewhere && (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-indigo-soft px-4 py-3 text-sm font-semibold text-indigo-ink">
                    <span>{t.exam.submittedElsewhere}</span>
                    {submittedElsewhere.attemptId && (
                      <ButtonLink
                        size="sm"
                        to={`/bank/${id}/result/${submittedElsewhere.attemptId}`}
                      >
                        {t.exam.viewResult}
                      </ButtonLink>
                    )}
                  </div>
                )}

                {sessionGone && (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-coral-soft px-4 py-3 text-sm font-semibold text-coral-ink">
                    <span>{t.exam.sessionGone}</span>
                    <ButtonLink size="sm" variant="secondary" to={`/bank/${id}`}>
                      {t.exam.backToBank}
                    </ButtonLink>
                  </div>
                )}

                {saveError && !locked && (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-coral-soft px-4 py-3 text-sm font-semibold text-coral-ink">
                    <span>{saveError}</span>
                    <Button size="sm" variant="secondary" onClick={retrySave}>
                      {t.exam.saveRetry}
                    </Button>
                  </div>
                )}

                {conflictRemote && !locked && (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-lemon-soft px-4 py-3 text-sm font-semibold text-lemon-ink">
                    <span>{t.exam.conflictBanner}</span>
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" onClick={() => resetSession(conflictRemote)}>
                        {t.exam.loadRemote}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => latestRef.current && persist(latestRef.current, true)}>
                        {t.exam.keepLocal}
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--oq-text-soft)]">
                  <span className="font-bold">
                    Câu {session.currentIndex + 1} / {session.questions.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="lg:hidden"
                      onClick={() => setMobilePaletteOpen(true)}
                    >
                      {t.exam.questionListToggle(answeredCount, session.questions.length)}
                    </Button>
                    <Button
                      variant={isFlagged ? 'secondary' : 'ghost'}
                      size="sm"
                      disabled={locked}
                      onClick={() => {
                        const cur = latestRef.current
                        if (!cur || locked) return
                        const nextFlags = isFlagged
                          ? cur.flaggedIds.filter((x) => x !== current.questionId)
                          : [...cur.flaggedIds, current.questionId]
                        persist({ ...cur, flaggedIds: nextFlags })
                      }}
                    >
                      {isFlagged ? t.exam.unflag : t.exam.flag}
                    </Button>
                  </div>
                </div>

                {/* No <form> submit on Enter: Enter never accidentally submits the exam */}
                <div className="rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-6 oq-shadow">
                  {current.type === 'multiple_choice' && (
                    <p className="mb-2 text-xs font-bold text-indigo-ink">{t.exam.multipleHint}</p>
                  )}
                  <p className="text-lg font-semibold leading-relaxed">
                    <MathText text={current.prompt} />
                  </p>

                  <div className="mt-5 space-y-2.5">
                    {current.options.map((opt, idx) => {
                      const picked = selected.includes(opt.id)
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={picked}
                          disabled={locked}
                          onClick={() => {
                            const cur = latestRef.current
                            if (!cur || locked) return
                            const clickAt = Date.now()
                            if (isPastDeadline(cur, clickAt)) {
                              setNowMs(clickAt)
                              if (!autoSubmittedRef.current) {
                                autoSubmittedRef.current = true
                                void doSubmitRef.current(cur.id, { merge: true })
                              }
                              return
                            }
                            const prevPicked = cur.answers[current.questionId] ?? []
                            const nextPicked =
                              current.type === 'multiple_choice'
                                ? prevPicked.includes(opt.id)
                                  ? prevPicked.filter((x) => x !== opt.id)
                                  : [...prevPicked, opt.id]
                                : [opt.id]
                            persist(
                              {
                                ...cur,
                                answers: { ...cur.answers, [current.questionId]: nextPicked },
                                answerTimestamps: {
                                  ...(cur.answerTimestamps ?? {}),
                                  [current.questionId]: clickAt,
                                },
                              },
                              false,
                              clickAt,
                            )
                          }}
                          className={
                            'flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors ' +
                            (picked
                              ? 'border-indigo-oq bg-indigo-soft font-semibold text-indigo-ink'
                              : 'border-[var(--oq-line)] bg-[var(--oq-bg)] hover:border-indigo-oq')
                          }
                        >
                          <span className="mt-0.5 shrink-0 font-bold">
                            {String.fromCharCode(65 + idx)}.
                          </span>
                          <span className="min-w-0 flex-1">
                            <MathText text={opt.content} />
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <Button
                    variant="secondary"
                    disabled={session.currentIndex === 0 || locked}
                    onClick={() => {
                      const cur = latestRef.current
                      if (cur && !locked) persist({ ...cur, currentIndex: cur.currentIndex - 1 })
                    }}
                  >
                    {t.exam.prevQuestion}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={session.currentIndex >= session.questions.length - 1 || locked}
                    onClick={() => {
                      const cur = latestRef.current
                      if (cur && !locked) persist({ ...cur, currentIndex: cur.currentIndex + 1 })
                    }}
                  >
                    {t.exam.nextQuestion}
                  </Button>
                </div>
              </div>

              {/* Question palette (desktop sidebar) */}
              <aside className="hidden rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-4 lg:block">
                <p className="text-sm font-bold">
                  Danh sách câu ({answeredCount}/{session.questions.length})
                </p>
                <p className="mt-0.5 text-xs text-[var(--oq-text-soft)]">
                  Chưa làm: {unansweredCount} · Đánh dấu: {session.flaggedIds.length}
                </p>
                <div className="mt-3 grid max-h-[340px] grid-cols-5 gap-1.5 overflow-y-auto pr-0.5 lg:max-h-none">
                  {session.questions.map((q, idx) => {
                    const done = (session.answers[q.questionId]?.length ?? 0) > 0
                    const flagged = session.flaggedIds.includes(q.questionId)
                    const active = idx === session.currentIndex
                    return (
                      <button
                        key={q.questionId}
                        type="button"
                        disabled={locked}
                        aria-label={`Câu ${idx + 1}${done ? ', đã trả lời' : ', chưa trả lời'}${flagged ? ', đánh dấu' : ''}`}
                        onClick={() => jumpToQuestion(idx)}
                        className={
                          'h-9 rounded-lg border text-xs font-bold tabular-nums transition-colors ' +
                          (active
                            ? 'border-indigo-oq ring-2 ring-indigo-oq/30 '
                            : 'border-[var(--oq-line)] ') +
                          (flagged
                            ? 'bg-lemon-soft text-lemon-ink'
                            : done
                              ? 'bg-indigo-soft text-indigo-ink'
                              : 'bg-[var(--oq-bg)] text-[var(--oq-text-soft)]')
                        }
                      >
                        {idx + 1}
                        {flagged ? '*' : ''}
                      </button>
                    )
                  })}
                </div>
                <div className="mt-4 space-y-2">
                  <Button
                    className="w-full"
                    disabled={submitting || Boolean(submittedElsewhere || sessionGone)}
                    onClick={() => setConfirmSubmit(true)}
                  >
                    {t.exam.submit}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full"
                    disabled={Boolean(submittedElsewhere || sessionGone)}
                    onClick={() => setConfirmAbandon(true)}
                  >
                    Hủy bài thi này
                  </Button>
                </div>
              </aside>
            </div>
          )
        )}
      </div>

      <Modal
        open={mobilePaletteOpen && session !== null}
        onClose={closeMobilePalette}
        title={session ? `Danh sách câu (${answeredCount}/${session.questions.length})` : 'Danh sách câu'}
      >
        {session && (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[var(--oq-text-soft)]">
              Câu hiện tại: {session.currentIndex + 1}/{session.questions.length} · Chưa làm:{' '}
              {unansweredCount} · Đánh dấu: {session.flaggedIds.length}
            </p>
            <div className="grid grid-cols-5 gap-1.5">
              {session.questions.map((q, idx) => {
                const done = (session.answers[q.questionId]?.length ?? 0) > 0
                const flagged = session.flaggedIds.includes(q.questionId)
                const active = idx === session.currentIndex
                return (
                  <button
                    key={q.questionId}
                    type="button"
                    disabled={locked}
                    aria-label={`Chuyển tới câu ${idx + 1}${done ? ', đã trả lời' : ', chưa trả lời'}${flagged ? ', đánh dấu' : ''}`}
                    onClick={() => jumpToQuestion(idx, true)}
                    className={
                      'h-10 rounded-lg border text-xs font-bold tabular-nums transition-colors ' +
                      (active
                        ? 'border-indigo-oq ring-2 ring-indigo-oq/30 '
                        : 'border-[var(--oq-line)] ') +
                      (flagged
                        ? 'bg-lemon-soft text-lemon-ink'
                        : done
                          ? 'bg-indigo-soft text-indigo-ink'
                          : 'bg-[var(--oq-bg)] text-[var(--oq-text-soft)]')
                    }
                  >
                    {idx + 1}
                    {flagged ? '*' : ''}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        title={t.exam.submitConfirmTitle}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmSubmit(false)}>
              {t.common.cancel}
            </Button>
            <Button
              disabled={submitting}
              onClick={() => session && void doSubmit(session.id)}
            >
              {t.exam.submit}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--oq-text-soft)]">
          {t.exam.submitConfirmBody(unansweredCount)}
        </p>
      </Modal>
      <Modal
        open={confirmAbandon}
        onClose={() => setConfirmAbandon(false)}
        title="Hủy bài thi đang làm?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmAbandon(false)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (session) await abandonExamSession(session.id)
                setConfirmAbandon(false)
                resetSession(null)
              }}
            >
              Hủy bài thi
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--oq-text-soft)]">
          Toàn bộ câu trả lời trong phiên thi này sẽ bị xóa và không lưu kết quả.
        </p>
      </Modal>

      <Modal
        open={pendingActive !== null}
        onClose={() => setPendingActive(null)}
        title={t.exam.activeSessionTitle}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                if (pendingActive) resetSession(pendingActive)
                setPendingActive(null)
              }}
            >
              {t.exam.resumeExisting}
            </Button>
            <Button variant="danger" onClick={() => void start(true)}>
              {t.exam.replaceExisting}
            </Button>
          </>
        }
      >
        {pendingActive && (
          <p className="text-sm text-[var(--oq-text-soft)]">
            {t.exam.activeSessionBody(
              t.banks.mockExam,
              countAnswered(pendingActive),
              pendingActive.questions.length,
            )}
          </p>
        )}
      </Modal>
    </ModeChrome>
  )
}
