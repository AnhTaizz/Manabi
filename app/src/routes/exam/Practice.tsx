import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ModeChrome, ModeLoading } from '../../components/study/ModeChrome'
import { MathText } from '../../components/MathText'
import { Button, ButtonLink } from '../../components/ui/Button'
import { NumberInput } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Toggle } from '../../components/ui/Toggle'
import { IconCheck, IconClose } from '../../components/ui/Icon'
import NotFound from '../NotFound'
import { useAsync } from '../../hooks/useAsync'
import { useKeyboard } from '../../hooks/useKeyboard'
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
  submitExamSession,
  subscribeSessionSync,
} from '../../store/examSessions'
import { countAnswered, gradeQuestion, selectExamQuestions, type ExamScope } from '../../lib/examEngine'
import type { ExamSession, QuestionId } from '../../lib/questionSchema'

export default function Practice() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const retryIds = (location.state as { retryQuestionIds?: QuestionId[] } | null)?.retryQuestionIds

  const { value: bank, loading } = useAsync(() => getQuestionBank(id), [id])
  const { value: questions = [] } = useAsync(() => listBankQuestions(id), [id])
  const { value: progress = new Map() } = useAsync(() => listBankProgress(id), [id])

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
  } = useSessionSaver()

  const [checkedExisting, setCheckedExisting] = useState(false)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [pendingRetry, setPendingRetry] = useState<{
    existing: ExamSession
    ids: QuestionId[]
  } | null>(null)
  const [pendingActive, setPendingActive] = useState<ExamSession | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState('')
  const [excludedNotice, setExcludedNotice] = useState(0)

  // Setup state
  const [scope, setScope] = useState<ExamScope>('all')
  const [rangeStart, setRangeStart] = useState(1)
  const [rangeEnd, setRangeEnd] = useState(50)
  const [chapter, setChapter] = useState('')
  const [count, setCount] = useState(0)
  const [shuffleQuestions, setShuffleQuestions] = useState(false)
  const [shuffleOptions, setShuffleOptions] = useState(false)
  const [showExplanation, setShowExplanation] = useState(true)
  const [setupError, setSetupError] = useState('')

  const chapters = useMemo(() => {
    const s = new Set<string>()
    for (const q of questions) if (q.chapter) s.add(q.chapter)
    return [...s]
  }, [questions])

  // On mount: always inspect existing active practice session first.
  // If arriving from "Làm lại câu sai", consume location.state immediately so F5 reload
  // resumes the saved retry session instead of wiping answers, and never silently drop
  // an unrelated in-progress practice session.
  useEffect(() => {
    if (!id || checkedExisting) return
    if (retryIds?.length && (!bank || questions.length === 0)) return
    let alive = true
    void getActiveSessionForBank(id, 'practice').then(async (found) => {
      if (!alive) return
      if (retryIds?.length && bank) {
        // Clear retryQuestionIds from history.state so F5 reload resumes IndexedDB session.
        navigate(location.pathname, { replace: true, state: null })
        const { snapshots } = selectExamQuestions(questions, progress, {
          scope: 'custom_ids',
          customQuestionIds: retryIds,
          shuffleQuestions: false,
          shuffleOptions: false,
        })
        if (snapshots.length === 0) {
          if (found) resetSession(found)
          else setSetupError('Không có câu hỏi hợp lệ nào khớp phạm vi đã chọn.')
          setCheckedExisting(true)
          return
        }
        const sameAsFound =
          found &&
          found.questions.length === snapshots.length &&
          found.questions.every((q, i) => q.questionId === snapshots[i].questionId)
        if (found && !sameAsFound) {
          resetSession(found)
          setPendingRetry({ existing: found, ids: retryIds })
          setCheckedExisting(true)
          return
        }
        if (found && sameAsFound) {
          resetSession(found)
          setCheckedExisting(true)
          return
        }
        try {
          const created = await createExamSession({
            bank,
            mode: 'practice',
            questions: snapshots,
            showExplanation: true,
          })
          if (alive) resetSession(created)
        } catch (err) {
          if (alive && err instanceof ActiveSessionError) {
            resetSession(err.active)
            setPendingRetry({ existing: err.active, ids: retryIds })
          }
        }
        if (alive) setCheckedExisting(true)
        return
      }
      if (found) resetSession(found)
      setCheckedExisting(true)
    })
    return () => {
      alive = false
    }
  }, [id, checkedExisting, retryIds, bank, questions, progress, navigate, location.pathname, resetSession])

  // Subscribe to multi-tab updates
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
    try {
      const created = await createExamSession(
        {
          bank,
          mode: 'practice',
          questions: snapshots,
          showExplanation,
        },
        { replace },
      )
      setPendingActive(null)
      setExcludedNotice(excludedUngradableCount)
      resetSession(created)
    } catch (err) {
      if (err instanceof ActiveSessionError) {
        setPendingActive(err.active)
      } else {
        setSetupError(err instanceof Error ? err.message : 'Không thể bắt đầu phiên luyện tập.')
      }
    }
  }

  const startPendingRetry = async () => {
    if (!bank || !pendingRetry) return
    const { snapshots } = selectExamQuestions(questions, progress, {
      scope: 'custom_ids',
      customQuestionIds: pendingRetry.ids,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    setPendingRetry(null)
    if (snapshots.length === 0) return
    setActionError('')
    try {
      const created = await createExamSession(
        {
          bank,
          mode: 'practice',
          questions: snapshots,
          showExplanation: true,
        },
        { replace: true },
      )
      resetSession(created)
    } catch {
      setActionError(t.exam.startFailed)
    }
  }

  const locked = Boolean(submittedElsewhere || sessionGone)
  const current = session?.questions[session.currentIndex]
  const isChecked = current ? session!.checkedIds.includes(current.questionId) : false
  const selected = current ? (session!.answers[current.questionId] ?? []) : []
  const isFlagged = current ? session!.flaggedIds.includes(current.questionId) : false

  const toggleOption = useCallback(
    (optId: string) => {
      const cur = latestRef.current
      if (!cur || !current || isChecked || locked) return
      const prev = cur.answers[current.questionId] ?? []
      const nextPicked =
        current.type === 'multiple_choice'
          ? prev.includes(optId)
            ? prev.filter((x) => x !== optId)
            : [...prev, optId]
          : [optId]
      const clickAt = Date.now()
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
    },
    [latestRef, current, isChecked, locked, persist],
  )

  const confirmCurrent = useCallback(() => {
    const cur = latestRef.current
    if (!cur || !current || isChecked || selected.length === 0 || locked) return
    persist({
      ...cur,
      checkedIds: [...cur.checkedIds, current.questionId],
    })
  }, [latestRef, current, isChecked, selected.length, locked, persist])

  const go = useCallback(
    (idx: number) => {
      const cur = latestRef.current
      if (!cur || locked) return
      const clamped = Math.max(0, Math.min(cur.questions.length - 1, idx))
      persist({ ...cur, currentIndex: clamped })
    },
    [latestRef, locked, persist],
  )

  const toggleFlag = useCallback(() => {
    const cur = latestRef.current
    if (!cur || !current || locked) return
    const exists = cur.flaggedIds.includes(current.questionId)
    persist({
      ...cur,
      flaggedIds: exists
        ? cur.flaggedIds.filter((x) => x !== current.questionId)
        : [...cur.flaggedIds, current.questionId],
    })
  }, [latestRef, current, locked, persist])

  const finish = useCallback(async () => {
    const cur = latestRef.current
    if (!cur || submitting || locked) return
    setSubmitting(true)
    setActionError('')
    try {
      await waitForIdle()
      const fresh = latestRef.current ?? cur
      const attempt = await submitExamSession(fresh.id, { local: fresh })
      if (mountedRef.current) {
        navigate(`/bank/${id}/result/${attempt.id}`, { replace: true })
      }
    } catch (err) {
      if (!mountedRef.current) return
      if (err instanceof SessionConflictError) setConflictRemote(err.remote)
      else if (err instanceof SessionGoneError) setSessionGone(true)
      else setActionError(t.exam.submitFailed)
    } finally {
      if (mountedRef.current) setSubmitting(false)
    }
  }, [latestRef, submitting, locked, waitForIdle, mountedRef, navigate, id, setConflictRemote, setSessionGone])

  useKeyboard(
    {
      ArrowLeft: () => session && go(session.currentIndex - 1),
      ArrowRight: () => session && go(session.currentIndex + 1),
      f: () => toggleFlag(),
      Enter: () => {
        if (!session || !current || locked) return
        if (!isChecked && selected.length > 0) confirmCurrent()
        else if (isChecked && session.currentIndex < session.questions.length - 1) {
          go(session.currentIndex + 1)
        }
      },
      '1': () => current?.options[0] && toggleOption(current.options[0].id),
      '2': () => current?.options[1] && toggleOption(current.options[1].id),
      '3': () => current?.options[2] && toggleOption(current.options[2].id),
      '4': () => current?.options[3] && toggleOption(current.options[3].id),
    },
    // Shortcuts listen on the window, so an open dialog has to switch them off.
    Boolean(session) && !locked && !submitting && !confirmAbandon && !pendingRetry && !pendingActive,
  )

  if (loading || !checkedExisting) return <ModeLoading />
  if (!bank) return <NotFound />

  return (
    <ModeChrome
      setId={id}
      title={t.banks.practice}
      subtitle={bank.title}
      onExit={() => navigate(`/bank/${id}`)}
      progress={
        session
          ? { value: session.checkedIds.length, max: session.questions.length }
          : undefined
      }
      actions={
        session && !locked && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setConfirmAbandon(true)}
          >
            Làm phiên mới
          </Button>
        )
      }
    >
      <div className="mx-auto w-full max-w-[820px] flex-1 px-4 py-6 sm:px-6">
        {!session ? (
          <div className="rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-6">
            <h1 className="text-xl font-bold">{t.exam.setupTitle('practice')}</h1>
            {setupError && (
              <p role="alert" className="mt-3 rounded-lg bg-coral-soft px-3 py-2 text-sm font-semibold text-coral-ink">
                {setupError}
              </p>
            )}
            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="practice-scope" className="mb-1.5 block text-sm font-semibold">{t.exam.scope}</label>
                <select
                  id="practice-scope"
                  aria-label={t.exam.scope}
                  value={scope}
                  onChange={(e) => setScope(e.target.value as ExamScope)}
                  className="w-full rounded-lg border border-[var(--oq-line)] bg-[var(--oq-surface)] px-3 py-2.5 text-sm font-semibold"
                >
                  <option value="all">{t.exam.scopeAll} ({questions.length})</option>
                  <option value="range">{t.exam.scopeRange}</option>
                  {chapters.length > 0 && <option value="chapter">{t.exam.scopeChapter}</option>}
                  <option value="unseen">{t.exam.scopeUnseen}</option>
                  <option value="wrong">{t.exam.scopeWrong}</option>
                  <option value="flagged">{t.exam.scopeFlagged}</option>
                </select>
              </div>

              {scope === 'range' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="practice-range-start" className="mb-1 block text-xs font-semibold">{t.exam.rangeFrom}</label>
                    <NumberInput
                      id="practice-range-start"
                      min={1}
                      max={questions.length}
                      value={rangeStart}
                      emptyValue={1}
                      onValueChange={setRangeStart}
                    />
                  </div>
                  <div>
                    <label htmlFor="practice-range-end" className="mb-1 block text-xs font-semibold">{t.exam.rangeTo}</label>
                    <NumberInput
                      id="practice-range-end"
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
                  <label htmlFor="practice-chapter" className="mb-1 block text-xs font-semibold">Chọn chương</label>
                  <select
                    id="practice-chapter"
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

              <div>
                <label htmlFor="practice-count" className="mb-1 block text-sm font-semibold">
                  {t.exam.questionCount} (0 = tất cả)
                </label>
                <NumberInput
                  id="practice-count"
                  min={0}
                  max={questions.length}
                  value={count}
                  emptyValue={0}
                  onValueChange={setCount}
                />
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
                <Toggle
                  label={t.exam.showExplanation}
                  checked={showExplanation}
                  onChange={setShowExplanation}
                />
              </div>

              <Button size="lg" className="w-full" onClick={() => void start(false)}>
                {t.exam.startPractice}
              </Button>
            </div>
          </div>
        ) : (
          current && (
            <div className="space-y-5">
              {excludedNotice > 0 && (
                <p role="status" className="rounded-xl bg-lemon-soft px-4 py-2.5 text-sm font-semibold text-lemon-ink">
                  {t.exam.ungradableExcluded(excludedNotice)}
                </p>
              )}

              {actionError && (
                <p role="alert" className="rounded-xl bg-coral-soft px-4 py-3 text-sm font-semibold text-coral-ink">
                  {actionError}
                </p>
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
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => resetSession(conflictRemote)}
                    >
                      {t.exam.loadRemote}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => latestRef.current && persist(latestRef.current, true)}
                    >
                      {t.exam.keepLocal}
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--oq-text-soft)]">
                <span className="font-bold">
                  Câu {session.currentIndex + 1} / {session.questions.length}
                  <span className="ml-2 font-normal text-xs">(gốc #{current.originalIndex})</span>
                </span>
                <Button variant={isFlagged ? 'secondary' : 'ghost'} size="sm" disabled={locked} onClick={toggleFlag}>
                  {isFlagged ? t.exam.unflag : t.exam.flag}
                </Button>
              </div>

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
                    const isRight = current.correctOptionIds.includes(opt.id)
                    let cls =
                      'border-[var(--oq-line)] bg-[var(--oq-bg)] hover:border-indigo-oq'
                    if (isChecked) {
                      if (isRight) cls = 'border-mint bg-mint-soft text-mint-ink font-semibold'
                      else if (picked) cls = 'border-coral bg-coral-soft text-coral-ink font-semibold'
                    } else if (picked) {
                      cls = 'border-indigo-oq bg-indigo-soft text-indigo-ink font-semibold'
                    }
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={picked}
                        disabled={isChecked || locked}
                        onClick={() => toggleOption(opt.id)}
                        className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${cls}`}
                      >
                        <span className="mt-0.5 shrink-0 font-bold">
                          {String.fromCharCode(65 + idx)}.
                        </span>
                        <span className="min-w-0 flex-1">
                          <MathText text={opt.content} />
                        </span>
                        {isChecked && isRight && <IconCheck width={18} height={18} className="shrink-0" />}
                        {isChecked && picked && !isRight && <IconClose width={18} height={18} className="shrink-0" />}
                      </button>
                    )
                  })}
                </div>

                {isChecked && (
                  <div className="mt-5 space-y-3">
                    {(() => {
                      const res = gradeQuestion(current, selected)
                      return (
                        <p
                          role="status"
                          className={
                            'font-bold ' +
                            (res === 'correct' ? 'text-mint-ink' : 'text-coral-ink')
                          }
                        >
                          {res === 'correct' ? t.exam.correct : t.exam.wrong}
                        </p>
                      )
                    })()}
                    {session.showExplanation && current.explanation && (
                      <div className="rounded-xl bg-[var(--oq-bg)] p-4 text-sm text-[var(--oq-text-soft)]">
                        <strong className="text-[var(--oq-text)]">{t.exam.explanation}: </strong>
                        <MathText text={current.explanation} />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="secondary"
                  disabled={session.currentIndex === 0 || locked}
                  onClick={() => go(session.currentIndex - 1)}
                >
                  {t.exam.prevQuestion}
                </Button>
                <div className="flex items-center gap-2">
                  {!isChecked ? (
                    <Button disabled={selected.length === 0 || locked} onClick={confirmCurrent}>
                      {t.exam.checkAnswer}
                    </Button>
                  ) : session.currentIndex < session.questions.length - 1 ? (
                    <Button disabled={locked} onClick={() => go(session.currentIndex + 1)}>
                      {t.exam.nextQuestion}
                    </Button>
                  ) : (
                    <Button disabled={submitting || locked} onClick={() => void finish()}>
                      {t.exam.finish}
                    </Button>
                  )}
                  <Button variant="ghost" disabled={submitting || locked} onClick={() => void finish()}>
                    {t.exam.submit}
                  </Button>
                </div>
              </div>
            </div>
          )
        )}
      </div>

      <Modal
        open={confirmAbandon}
        onClose={() => setConfirmAbandon(false)}
        title="Bắt đầu phiên luyện tập mới?"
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
              Bỏ phiên hiện tại
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--oq-text-soft)]">
          Các câu trả lời trong phiên luyện tập đang làm dở sẽ bị xóa.
        </p>
      </Modal>

      <Modal
        open={pendingRetry !== null}
        onClose={() => setPendingRetry(null)}
        title={t.exam.retryConfirmTitle}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPendingRetry(null)}>
              {t.exam.resumeExisting}
            </Button>
            <Button variant="danger" onClick={() => void startPendingRetry()}>
              {t.exam.startRetryAnyway}
            </Button>
          </>
        }
      >
        {pendingRetry && (
          <p className="text-sm text-[var(--oq-text-soft)]">
            {t.exam.retryConfirmBody(
              countAnswered(pendingRetry.existing),
              pendingRetry.existing.questions.length,
            )}
          </p>
        )}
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
              t.banks.practice,
              countAnswered(pendingActive),
              pendingActive.questions.length,
            )}
          </p>
        )}
      </Modal>
    </ModeChrome>
  )
}
