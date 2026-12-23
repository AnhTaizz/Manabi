import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ModeChrome, ModeLoading } from '../../components/study/ModeChrome'
import { MathText } from '../../components/MathText'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Toggle } from '../../components/ui/Toggle'
import { IconCheck, IconClose } from '../../components/ui/Icon'
import NotFound from '../NotFound'
import { useAsync } from '../../hooks/useAsync'
import { useKeyboard } from '../../hooks/useKeyboard'
import { t } from '../../i18n/vi'
import { getQuestionBank, listBankProgress, listBankQuestions } from '../../store/questionBanks'
import {
  abandonExamSession,
  createExamSession,
  getActiveSessionForBank,
  getExamSession,
  saveExamSession,
  submitExamSession,
  subscribeSessionSync,
} from '../../store/examSessions'
import { gradeQuestion, selectExamQuestions, type ExamScope } from '../../lib/examEngine'
import type { ExamSession, QuestionId } from '../../lib/questionSchema'

export default function Practice() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const retryIds = (location.state as { retryQuestionIds?: QuestionId[] } | null)?.retryQuestionIds

  const { value: bank, loading } = useAsync(() => getQuestionBank(id), [id])
  const { value: questions = [] } = useAsync(() => listBankQuestions(id), [id])
  const { value: progress = new Map() } = useAsync(() => listBankProgress(id), [id])

  const [session, setSession] = useState<ExamSession | null>(null)
  const [checkedExisting, setCheckedExisting] = useState(() => Boolean(retryIds?.length))
  const [conflictRemote, setConflictRemote] = useState<ExamSession | null>(null)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Setup state
  const [scope, setScope] = useState<ExamScope>(retryIds?.length ? 'custom_ids' : 'all')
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

  // Resume active practice session unless explicitly retrying wrong questions
  useEffect(() => {
    if (!id || checkedExisting) return
    void getActiveSessionForBank(id, 'practice').then((found) => {
      if (found) setSession(found)
      setCheckedExisting(true)
    })
  }, [id, checkedExisting])

  // Auto-start when arriving from "Làm lại câu sai"
  useEffect(() => {
    if (!bank || questions.length === 0 || !retryIds?.length || session) return
    const { snapshots } = selectExamQuestions(questions, progress, {
      scope: 'custom_ids',
      customQuestionIds: retryIds,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    if (snapshots.length === 0) return
    void createExamSession({
      bank,
      mode: 'practice',
      questions: snapshots,
      showExplanation: true,
    }).then(setSession)
  }, [bank, questions, progress, retryIds, session])

  // Subscribe to multi-tab updates
  useEffect(() => {
    if (!session) return
    return subscribeSessionSync(session.id, () => {
      void getExamSession(session.id).then((remote) => {
        if (remote && remote.revision > session.revision) setConflictRemote(remote)
      })
    })
  }, [session])

  const persist = useCallback(async (next: ExamSession, force = false) => {
    setSession(next)
    const res = await saveExamSession(next, { force })
    if (res.ok) {
      setSession(res.session)
      setConflictRemote(null)
    } else {
      setConflictRemote(res.remote)
    }
  }, [])

  const start = async () => {
    if (!bank) return
    setSetupError('')
    const { snapshots } = selectExamQuestions(questions, progress, {
      scope,
      rangeStart,
      rangeEnd,
      chapter,
      customQuestionIds: retryIds,
      count: count > 0 ? count : undefined,
      shuffleQuestions,
      shuffleOptions,
    })
    if (snapshots.length === 0) {
      setSetupError('Không có câu hỏi hợp lệ nào khớp phạm vi đã chọn.')
      return
    }
    const created = await createExamSession({
      bank,
      mode: 'practice',
      questions: snapshots,
      showExplanation,
    })
    setSession(created)
  }

  const current = session?.questions[session.currentIndex]
  const isChecked = current ? session!.checkedIds.includes(current.questionId) : false
  const selected = current ? (session!.answers[current.questionId] ?? []) : []
  const isFlagged = current ? session!.flaggedIds.includes(current.questionId) : false

  const toggleOption = useCallback(
    (optId: string) => {
      if (!session || !current || isChecked) return
      const prev = session.answers[current.questionId] ?? []
      const nextPicked =
        current.type === 'multiple_choice'
          ? prev.includes(optId)
            ? prev.filter((x) => x !== optId)
            : [...prev, optId]
          : [optId]
      void persist({
        ...session,
        answers: { ...session.answers, [current.questionId]: nextPicked },
      })
    },
    [session, current, isChecked, persist],
  )

  const confirmCurrent = useCallback(() => {
    if (!session || !current || isChecked || selected.length === 0) return
    void persist({
      ...session,
      checkedIds: [...session.checkedIds, current.questionId],
    })
  }, [session, current, isChecked, selected.length, persist])

  const go = useCallback(
    (idx: number) => {
      if (!session) return
      const clamped = Math.max(0, Math.min(session.questions.length - 1, idx))
      void persist({ ...session, currentIndex: clamped })
    },
    [session, persist],
  )

  const toggleFlag = useCallback(() => {
    if (!session || !current) return
    const exists = session.flaggedIds.includes(current.questionId)
    void persist({
      ...session,
      flaggedIds: exists
        ? session.flaggedIds.filter((x) => x !== current.questionId)
        : [...session.flaggedIds, current.questionId],
    })
  }, [session, current, persist])

  const finish = useCallback(async () => {
    if (!session || submitting) return
    setSubmitting(true)
    try {
      const attempt = await submitExamSession(session.id)
      navigate(`/bank/${id}/result/${attempt.id}`, { replace: true })
    } finally {
      setSubmitting(false)
    }
  }, [session, submitting, navigate, id])

  useKeyboard(
    {
      ArrowLeft: () => session && go(session.currentIndex - 1),
      ArrowRight: () => session && go(session.currentIndex + 1),
      f: () => toggleFlag(),
      Enter: () => {
        if (!session || !current) return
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
    Boolean(session),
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
        session && (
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
                <label className="mb-1.5 block text-sm font-semibold">{t.exam.scope}</label>
                <select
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
                    <label className="mb-1 block text-xs font-semibold">{t.exam.rangeFrom}</label>
                    <Input
                      type="number"
                      min={1}
                      max={questions.length}
                      value={rangeStart}
                      onChange={(e) => setRangeStart(Number(e.target.value) || 1)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{t.exam.rangeTo}</label>
                    <Input
                      type="number"
                      min={1}
                      max={questions.length}
                      value={rangeEnd}
                      onChange={(e) => setRangeEnd(Number(e.target.value) || questions.length)}
                    />
                  </div>
                </div>
              )}

              {scope === 'chapter' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold">Chọn chương</label>
                  <select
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
                <label className="mb-1 block text-sm font-semibold">
                  {t.exam.questionCount} (0 = tất cả)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={questions.length}
                  value={count}
                  onChange={(e) => setCount(Math.max(0, Number(e.target.value) || 0))}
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

              <Button size="lg" className="w-full" onClick={() => void start()}>
                {t.exam.startPractice}
              </Button>
            </div>
          </div>
        ) : (
          current && (
            <div className="space-y-5">
              {conflictRemote && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-lemon-soft px-4 py-3 text-sm font-semibold text-lemon-ink">
                  <span>{t.exam.conflictBanner}</span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => { setSession(conflictRemote); setConflictRemote(null) }}>
                      {t.exam.loadRemote}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void persist(session, true)}>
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
                <Button variant={isFlagged ? 'secondary' : 'ghost'} size="sm" onClick={toggleFlag}>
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
                        disabled={isChecked}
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
                  disabled={session.currentIndex === 0}
                  onClick={() => go(session.currentIndex - 1)}
                >
                  {t.exam.prevQuestion}
                </Button>
                <div className="flex items-center gap-2">
                  {!isChecked ? (
                    <Button disabled={selected.length === 0} onClick={confirmCurrent}>
                      {t.exam.checkAnswer}
                    </Button>
                  ) : session.currentIndex < session.questions.length - 1 ? (
                    <Button onClick={() => go(session.currentIndex + 1)}>
                      {t.exam.nextQuestion}
                    </Button>
                  ) : (
                    <Button disabled={submitting} onClick={() => void finish()}>
                      {t.exam.finish}
                    </Button>
                  )}
                  <Button variant="ghost" disabled={submitting} onClick={() => void finish()}>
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
                setSession(null)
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
    </ModeChrome>
  )
}
