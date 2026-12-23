import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ModeChrome, ModeLoading } from '../../components/study/ModeChrome'
import { MathText } from '../../components/MathText'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Toggle } from '../../components/ui/Toggle'
import NotFound from '../NotFound'
import { useAsync } from '../../hooks/useAsync'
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
import { selectExamQuestions, type ExamScope } from '../../lib/examEngine'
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

  const [session, setSession] = useState<ExamSession | null>(null)
  const [checkedExisting, setCheckedExisting] = useState(false)
  const [conflictRemote, setConflictRemote] = useState<ExamSession | null>(null)
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const autoSubmittedRef = useRef(false)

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

  const chapters = useMemo(() => {
    const s = new Set<string>()
    for (const q of questions) if (q.chapter) s.add(q.chapter)
    return [...s]
  }, [questions])

  const doSubmit = useCallback(
    async (sessionId: string) => {
      if (submitting) return
      setSubmitting(true)
      setConfirmSubmit(false)
      try {
        const attempt = await submitExamSession(sessionId)
        navigate(`/bank/${id}/result/${attempt.id}`, { replace: true })
      } finally {
        setSubmitting(false)
      }
    },
    [submitting, navigate, id],
  )

  useEffect(() => {
    if (!id || checkedExisting) return
    void getActiveSessionForBank(id, 'exam').then((found) => {
      if (found) setSession(found)
      setCheckedExisting(true)
    })
  }, [id, checkedExisting])

  // Absolute deadline timer + visibilitychange sync + auto-submit on expiry
  useEffect(() => {
    if (!session?.deadlineAt) return
    const deadline = session.deadlineAt
    const tick = () => {
      const currentNow = Date.now()
      setNowMs(currentNow)
      if (deadline - currentNow <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true
        void doSubmit(session.id)
      }
    }
    const timer = window.setInterval(tick, 500)
    const onVis = () => tick()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [session?.deadlineAt, session?.id, doSubmit])

  const remainingMs = session?.deadlineAt ? Math.max(0, session.deadlineAt - nowMs) : null

  // Multi-tab sync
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
      count: count > 0 ? count : undefined,
      shuffleQuestions,
      shuffleOptions,
    })
    if (snapshots.length === 0) {
      setSetupError('Không có câu hỏi hợp lệ nào khớp phạm vi đã chọn.')
      return
    }
    autoSubmittedRef.current = false
    setNowMs(Date.now())
    const created = await createExamSession({
      bank,
      mode: 'exam',
      questions: snapshots,
      showExplanation: false,
      durationMinutes: durationMinutes > 0 ? durationMinutes : null,
    })
    setSession(created)
  }

  if (loading || !checkedExisting) return <ModeLoading />
  if (!bank) return <NotFound />

  const current = session?.questions[session.currentIndex]
  const selected = current ? (session!.answers[current.questionId] ?? []) : []
  const isFlagged = current ? session!.flaggedIds.includes(current.questionId) : false
  const answeredCount = session
    ? session.questions.filter((q) => (session.answers[q.questionId]?.length ?? 0) > 0).length
    : 0
  const unansweredCount = session ? session.questions.length - answeredCount : 0
  const isTimeLow =
    remainingMs !== null &&
    session?.durationMinutes &&
    remainingMs > 0 &&
    remainingMs <= Math.min(5 * 60_000, session.durationMinutes * 60_000 * 0.2)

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
                  (isTimeLow
                    ? 'bg-coral-soft text-coral-ink'
                    : 'bg-[var(--oq-surface)] text-[var(--oq-text)]')
                }
              >
                {formatClock(remainingMs)}
              </span>
            )}
            <Button size="sm" disabled={submitting} onClick={() => setConfirmSubmit(true)}>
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
              )}

              <div className="grid gap-3 sm:grid-cols-2">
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
                <div>
                  <label className="mb-1 block text-sm font-semibold">
                    {t.exam.timeLimit} (0 = {t.exam.noTimeLimit})
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={300}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Math.max(0, Number(e.target.value) || 0))}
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

              <Button size="lg" className="w-full" onClick={() => void start()}>
                {t.exam.startExam}
              </Button>
            </div>
          </div>
        ) : (
          current && (
            <div className="grid gap-6 lg:grid-cols-[1fr_240px]">
              <div className="space-y-4">
                {isTimeLow && (
                  <p role="alert" className="rounded-xl bg-coral-soft px-4 py-2.5 text-sm font-bold text-coral-ink">
                    {t.exam.timeLow} ({formatClock(remainingMs!)})
                  </p>
                )}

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

                <div className="flex items-center justify-between text-sm text-[var(--oq-text-soft)]">
                  <span className="font-bold">
                    Câu {session.currentIndex + 1} / {session.questions.length}
                  </span>
                  <Button
                    variant={isFlagged ? 'secondary' : 'ghost'}
                    size="sm"
                    onClick={() => {
                      const nextFlags = isFlagged
                        ? session.flaggedIds.filter((x) => x !== current.questionId)
                        : [...session.flaggedIds, current.questionId]
                      void persist({ ...session, flaggedIds: nextFlags })
                    }}
                  >
                    {isFlagged ? t.exam.unflag : t.exam.flag}
                  </Button>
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
                          onClick={() => {
                            const nextPicked =
                              current.type === 'multiple_choice'
                                ? picked
                                  ? selected.filter((x) => x !== opt.id)
                                  : [...selected, opt.id]
                                : [opt.id]
                            void persist({
                              ...session,
                              answers: { ...session.answers, [current.questionId]: nextPicked },
                            })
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
                    disabled={session.currentIndex === 0}
                    onClick={() => void persist({ ...session, currentIndex: session.currentIndex - 1 })}
                  >
                    {t.exam.prevQuestion}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={session.currentIndex >= session.questions.length - 1}
                    onClick={() => void persist({ ...session, currentIndex: session.currentIndex + 1 })}
                  >
                    {t.exam.nextQuestion}
                  </Button>
                </div>
              </div>

              {/* Question palette */}
              <aside className="rounded-2xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-4">
                <p className="text-sm font-bold">
                  Danh sách câu ({answeredCount}/{session.questions.length})
                </p>
                <p className="mt-0.5 text-xs text-[var(--oq-text-soft)]">
                  Chưa làm: {unansweredCount} · Đánh dấu: {session.flaggedIds.length}
                </p>
                <div className="mt-3 grid grid-cols-5 gap-1.5">
                  {session.questions.map((q, idx) => {
                    const done = (session.answers[q.questionId]?.length ?? 0) > 0
                    const flagged = session.flaggedIds.includes(q.questionId)
                    const active = idx === session.currentIndex
                    return (
                      <button
                        key={q.questionId}
                        type="button"
                        aria-label={`Câu ${idx + 1}${done ? ', đã trả lời' : ', chưa trả lời'}${flagged ? ', đánh dấu' : ''}`}
                        onClick={() => void persist({ ...session, currentIndex: idx })}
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
                    disabled={submitting}
                    onClick={() => setConfirmSubmit(true)}
                  >
                    {t.exam.submit}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full"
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
                setSession(null)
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
    </ModeChrome>
  )
}
