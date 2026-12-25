import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Page } from '../components/layout/AppShell'
import { MathText } from '../components/MathText'
import { TopicProgress } from '../components/TopicProgress'
import { Button, ButtonLink, IconButton } from '../components/ui/Button'
import { Input, Select, Textarea } from '../components/ui/Input'
import { Menu } from '../components/ui/Menu'
import { Modal } from '../components/ui/Modal'
import { ProgressBar } from '../components/ui/Progress'
import { IconClose, IconEdit, IconMore, IconPlus, IconShare, IconTrash } from '../components/ui/Icon'
import NotFound from './NotFound'
import { useAsync } from '../hooks/useAsync'
import { t } from '../i18n/vi'
import { listFolders } from '../store/sets'
import {
  deleteQuestion,
  deleteQuestionBank,
  duplicateQuestionBank,
  exportQuestionBankJson,
  getQuestionBank,
  listBankAttempts,
  listBankProgress,
  listBankQuestions,
  moveBankToFolder,
  resetBankProgress,
  updateQuestionBankMeta,
  upsertQuestion,
} from '../store/questionBanks'
import { getActiveSessionForBank } from '../store/examSessions'
import { chapterStats, reviewQuestionIds, summarizeQuestions } from '../lib/bankStats'
import { countAnswered, formatScore10, matchQuestions, percentCorrect } from '../lib/examEngine'
import { REVIEW_STREAK } from '../lib/review'
import { download, slugify } from '../lib/exportSet'
import { formatRelative } from '../lib/format'
import { fold } from '../lib/search'
import { newId } from '../lib/id'
import {
  isQuestionGradable,
  type Question,
  type QuestionOption,
  type QuestionProgress,
  type QuestionType,
} from '../lib/questionSchema'

const PAGE_SIZE = 50

export default function BankDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()

  const { value: bank, loading, refresh: refreshBank } = useAsync(() => getQuestionBank(id), [id])
  const { value: questions = [], refresh: refreshQuestions } = useAsync(
    () => listBankQuestions(id),
    [id],
  )
  const { value: progress, refresh: refreshProgress } = useAsync(() => listBankProgress(id), [id])
  const { value: attempts = [], refresh: refreshAttempts } = useAsync(
    () => listBankAttempts(id),
    [id],
  )
  const [showAllAttempts, setShowAllAttempts] = useState(false)
  const [showAllChapters, setShowAllChapters] = useState(false)
  const { value: activeSession, refresh: refreshActive } = useAsync(() => getActiveSessionForBank(id), [id])
  const { value: folders = [] } = useAsync(listFolders, [])

  const [chapter, setChapter] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [showAllAnswers, setShowAllAnswers] = useState(false)
  const [revealedIds, setRevealedIds] = useState<ReadonlySet<string>>(new Set())

  // Modals
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [editMetaOpen, setEditMetaOpen] = useState(false)
  const [metaTitle, setMetaTitle] = useState('')
  const [metaDesc, setMetaDesc] = useState('')
  const [metaSubject, setMetaSubject] = useState('')

  // Single-question editor modal (prevents mounting 1,000 forms at once!)
  const [editingQ, setEditingQ] = useState<Question | null>(null)
  const [qType, setQType] = useState<QuestionType>('single_choice')
  const [qPrompt, setQPrompt] = useState('')
  const [qOptions, setQOptions] = useState<QuestionOption[]>([])
  const [qCorrect, setQCorrect] = useState<string[]>([])
  const [qExplanation, setQExplanation] = useState('')
  const [qChapter, setQChapter] = useState('')
  const [qLockOrder, setQLockOrder] = useState(false)
  const [qError, setQError] = useState('')

  // Undo last deleted question (including its study progress)
  const [lastDeleted, setLastDeleted] = useState<{
    question: Question
    progress?: QuestionProgress
  } | null>(null)

  const chapters = useMemo(() => {
    const set = new Set<string>()
    for (const q of questions) if (q.chapter) set.add(q.chapter)
    return [...set]
  }, [questions])

  const filtered = useMemo(() => {
    const qFold = fold(query)
    return questions.filter((q) => {
      if (chapter && q.chapter !== chapter) return false
      if (!qFold) return true
      return (
        fold(q.prompt).includes(qFold) ||
        fold(q.id).includes(qFold) ||
        q.options.some((o) => fold(o.content).includes(qFold))
      )
    })
  }, [questions, chapter, query])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const visible = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  const stats = useMemo(() => {
    const rows = progress ?? new Map<string, QuestionProgress>()
    const summary = summarizeQuestions(questions, rows)
    const gradable = questions.filter(isQuestionGradable)
    const correct = gradable.filter((q) => rows.get(q.id)?.status === 'correct').length
    return {
      ...summary,
      ungradable: questions.length - summary.total,
      correct,
      flagged: questions.filter((q) => rows.get(q.id)?.flagged).length,
      percent: percentCorrect(correct, summary.total),
      reviewIds: reviewQuestionIds(questions, rows),
      dueIds: matchQuestions(questions, rows, { scope: 'all', status: 'due' }).gradable.map((q) => q.id),
      chapters: chapterStats(questions, rows),
    }
  }, [questions, progress])

  const practise = (retryQuestionIds: string[]) =>
    navigate(`/bank/${id}/practice`, { state: { retryQuestionIds } })

  if (loading) return <Page />
  if (!bank) return <NotFound />

  const openEditMeta = () => {
    setMetaTitle(bank.title)
    setMetaDesc(bank.description)
    setMetaSubject(bank.subject ?? '')
    setEditMetaOpen(true)
  }

  const openQuestionModal = (q?: Question) => {
    setQError('')
    if (q) {
      setEditingQ(q)
      setQType(q.type)
      setQPrompt(q.prompt)
      setQOptions(q.options.map((o) => ({ ...o })))
      setQCorrect([...q.correctOptionIds])
      setQExplanation(q.explanation ?? '')
      setQChapter(q.chapter ?? '')
      setQLockOrder(q.lockOptionOrder === true)
    } else {
      const nextIdx = (questions.at(-1)?.originalIndex ?? 0) + 1
      setEditingQ({
        id: `q${nextIdx}-${newId().slice(0, 4)}`,
        bankId: bank.id,
        originalIndex: nextIdx,
        type: 'single_choice',
        prompt: '',
        options: [
          { id: 'opt-0', content: '' },
          { id: 'opt-1', content: '' },
          { id: 'opt-2', content: '' },
          { id: 'opt-3', content: '' },
        ],
        correctOptionIds: [],
      })
      setQType('single_choice')
      setQPrompt('')
      setQOptions([
        { id: 'opt-0', content: '' },
        { id: 'opt-1', content: '' },
        { id: 'opt-2', content: '' },
        { id: 'opt-3', content: '' },
      ])
      setQCorrect([])
      setQExplanation('')
      setQChapter(chapter)
      setQLockOrder(false)
    }
  }

  const saveQuestionModal = async () => {
    if (!editingQ) return
    const cleanOpts = qOptions.filter((o) => o.content.trim() !== '')
    if (!qPrompt.trim()) {
      setQError(t.banks.promptMissing)
      return
    }
    if (cleanOpts.length < 2) {
      setQError(t.banks.optionsMissing)
      return
    }
    const validCorrect = qCorrect.filter((cid) => cleanOpts.some((o) => o.id === cid))
    if (validCorrect.length < qCorrect.length) {
      setQError(t.banks.correctOptionEmpty)
      return
    }
    if ((qType === 'single_choice' || qType === 'true_false') && validCorrect.length > 1) {
      setQError(t.banks.onlyOneCorrect)
      return
    }
    await upsertQuestion(bank.id, {
      id: editingQ.id,
      originalIndex: editingQ.originalIndex,
      type: qType,
      prompt: qPrompt,
      options: cleanOpts,
      correctOptionIds: validCorrect,
      ...(qExplanation.trim() ? { explanation: qExplanation } : {}),
      ...(qChapter.trim() ? { chapter: qChapter.trim() } : {}),
      ...(editingQ.difficulty ? { difficulty: editingQ.difficulty } : {}),
      ...(editingQ.tags && editingQ.tags.length > 0 ? { tags: editingQ.tags } : {}),
      ...(editingQ.source ? { source: editingQ.source } : {}),
      ...(qLockOrder ? { lockOptionOrder: true } : {}),
      ...(editingQ.metadata ? { metadata: editingQ.metadata } : {}),
    })
    setEditingQ(null)
    refreshBank()
    refreshQuestions()
  }

  const handleDeleteQuestion = async (qId: string) => {
    const removed = await deleteQuestion(bank.id, qId)
    if (removed) setLastDeleted(removed)
    refreshBank()
    refreshQuestions()
    refreshProgress()
  }

  const handleUndoDelete = async () => {
    if (!lastDeleted) return
    const { bankId: _b, ...rest } = lastDeleted.question
    await upsertQuestion(bank.id, rest, lastDeleted.progress)
    setLastDeleted(null)
    refreshBank()
    refreshQuestions()
    refreshProgress()
  }

  const toggleReveal = (qId: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev)
      if (next.has(qId)) next.delete(qId)
      else next.add(qId)
      return next
    })
  }

  return (
    <Page width="max-w-[1100px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-indigo-soft px-2 py-0.5 text-xs font-bold text-indigo-ink">
              {t.banks.badge}
            </span>
            {bank.subject && (
              <span className="min-w-0 text-xs font-semibold wrap-anywhere text-[var(--oq-text-soft)]">
                {bank.subject}
              </span>
            )}
          </div>
          <h1 className="mt-1.5 text-2xl font-bold leading-tight wrap-anywhere sm:text-3xl">
            {bank.title}
          </h1>
          {bank.description && (
            <p className="mt-2 max-w-2xl text-sm wrap-anywhere text-[var(--oq-text-soft)]">{bank.description}</p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-[var(--oq-text-faint)]">
            <span>{t.banks.questionsCount(questions.length)}</span>
            {stats.ungradable > 0 && (
              <span className="text-lemon-ink">
                {t.banks.ungradableCount(stats.ungradable)}
              </span>
            )}
            {folders.length > 0 && (
              <label className="flex items-center text-[var(--oq-text-soft)]">
                {t.set.folder}
                <Select
                  value={bank.folderId ?? ''}
                  onChange={async (e) => {
                    await moveBankToFolder(bank.id, e.target.value || undefined)
                    refreshBank()
                  }}
                  className="ml-2 min-h-10 max-w-56 !px-2 !py-1 pointer-fine:min-h-0 pointer-fine:!text-xs"
                >
                  <option value="">{t.set.noFolder}</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </Select>
              </label>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <IconButton label={t.banks.editBank} onClick={openEditMeta}>
            <IconEdit />
          </IconButton>
          <Menu
            align="right"
            trigger={({ toggle }) => (
              <IconButton label={t.set.more} onClick={toggle}>
                <IconMore />
              </IconButton>
            )}
            items={[
              {
                label: t.banks.addQuestion,
                icon: <IconPlus width={16} height={16} />,
                onSelect: () => openQuestionModal(),
              },
              {
                label: t.banks.exportJson,
                icon: <IconShare width={16} height={16} />,
                onSelect: async () => {
                  const json = await exportQuestionBankJson(bank.id)
                  if (json) download(`${slugify(bank.title)}.json`, json)
                },
              },
              {
                label: t.banks.duplicate,
                onSelect: async () => {
                  const copy = await duplicateQuestionBank(bank.id)
                  if (copy) navigate(`/bank/${copy.id}`)
                },
              },
              {
                label: t.banks.resetProgress,
                onSelect: () => setConfirmReset(true),
              },
              {
                label: t.banks.deleteBank,
                icon: <IconTrash width={16} height={16} />,
                danger: true,
                onSelect: () => setConfirmDelete(true),
              },
            ]}
          />
        </div>
      </div>

      {(stats.done > 0 || stats.flagged > 0) && (
        <div className="mt-5 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
            <span>
              {t.banks.correctOf(stats.correct, stats.total)}
            </span>
            <span className="text-[var(--oq-text-soft)]">
              {[
                t.banks.doneCount(stats.done),
                ...(stats.review > 0 ? [t.stats.toReview(stats.review)] : []),
                ...(stats.flagged > 0 ? [t.banks.flaggedCount(stats.flagged)] : []),
              ].join(' · ')}
            </span>
          </div>
          <ProgressBar className="mt-2" value={stats.percent} color="var(--color-mint)" />
          {stats.dueIds.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="min-w-0 flex-1 basis-60 text-[13px] text-[var(--oq-text-soft)]">
                {t.banks.dueRule}
              </p>
              <Button size="sm" onClick={() => practise(stats.dueIds)}>
                {t.banks.reviewDue(stats.dueIds.length)}
              </Button>
            </div>
          )}
          {stats.review > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="min-w-0 flex-1 basis-60 text-[13px] text-[var(--oq-text-soft)]">
                {t.banks.reviewRule(REVIEW_STREAK)}
              </p>
              <Button size="sm" onClick={() => practise(stats.reviewIds)}>
                {t.banks.reviewWrong(stats.review)}
              </Button>
            </div>
          )}
        </div>
      )}

      {activeSession && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-indigo-soft px-4 py-2 text-sm font-semibold">
          <span>
            {t.banks.resumeSession(
              activeSession.mode === 'exam' ? t.banks.mockExam : t.banks.practice,
              countAnswered(activeSession),
              activeSession.questions.length,
            )}
          </span>
          <ButtonLink
            to={`/bank/${bank.id}/${activeSession.mode === 'exam' ? 'exam' : 'practice'}`}
            variant="secondary"
            size="sm"
          >
            {t.banks.resumeAction}
          </ButtonLink>
        </div>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link
          to={`/bank/${bank.id}/practice`}
          className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-5 transition-colors hover:border-indigo-oq"
        >
          <p className="text-lg font-bold text-indigo-ink">{t.banks.practice}</p>
          <p className="mt-1 text-sm text-[var(--oq-text-soft)]">{t.banks.practiceDesc}</p>
        </Link>
        <Link
          to={`/bank/${bank.id}/exam`}
          className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-5 transition-colors hover:border-indigo-oq"
        >
          <p className="text-lg font-bold text-indigo-ink">{t.banks.mockExam}</p>
          <p className="mt-1 text-sm text-[var(--oq-text-soft)]">{t.banks.mockExamDesc}</p>
        </Link>
      </div>

      {stats.answers > 0 && stats.chapters.some((c) => c.chapter) && (
        <section className="mt-8" aria-labelledby="by-chapter">
          <h2 id="by-chapter" className="text-base font-bold">{t.banks.byChapter}</h2>
          <p className="mt-0.5 text-[13px] text-[var(--oq-text-soft)]">{t.banks.byChapterHint}</p>
          <ul className="mt-2 space-y-2">
            {(showAllChapters ? stats.chapters : stats.chapters.slice(0, 5)).map((c) => {
              const name = c.chapter || t.banks.noChapter
              return (
                <li
                  key={c.chapter}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-4 py-3"
                >
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="text-sm font-semibold wrap-anywhere">{name}</p>
                    <TopicProgress stats={c} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {c.review > 0 && (
                      <Button
                        size="sm"
                        aria-label={t.banks.reviewChapterLabel(c.review, name)}
                        onClick={() => practise(c.reviewIds)}
                      >
                        {t.banks.reviewWrong(c.review)}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={t.banks.practiceChapterLabel(name)}
                      onClick={() => practise(c.questionIds)}
                    >
                      {t.banks.practiceChapter}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
          {!showAllChapters && stats.chapters.length > 5 && (
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setShowAllChapters(true)}>
              {t.banks.showAllChapters(stats.chapters.length)}
            </Button>
          )}
        </section>
      )}

      {attempts.length > 0 && (
        <section className="mt-8">
          <h2 className="text-base font-bold">{t.banks.history}</h2>
          <div className="mt-2 space-y-2">
            {(showAllAttempts ? attempts : attempts.slice(0, 5)).map((a) => (
              <Link
                key={a.id}
                to={`/bank/${bank.id}/result/${a.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-4 py-3 text-sm transition-colors hover:border-indigo-oq"
              >
                <span className="font-semibold">
                  {a.mode === 'exam' ? t.banks.mockExam : t.banks.practice} ·{' '}
                  {t.exam.score10(formatScore10(a.rawScore10))} ({a.correct}/{a.total})
                </span>
                <span className="text-xs text-[var(--oq-text-soft)]">
                  {formatRelative(a.completedAt)}
                </span>
              </Link>
            ))}
          </div>
          {!showAllAttempts && attempts.length > 5 && (
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setShowAllAttempts(true)}>
              {t.banks.showAllHistory(attempts.length)}
            </Button>
          )}
        </section>
      )}

      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">
            {t.banks.listTitle(filtered.length)}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowAllAnswers((v) => !v)}
            >
              {showAllAnswers ? t.banks.hideAnswers : t.banks.showAnswers}
            </Button>
            <Button size="sm" onClick={() => openQuestionModal()}>
              {t.banks.addQuestion}
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
            placeholder={t.banks.searchQuestions}
            aria-label={t.banks.searchQuestions}
            className="max-w-sm !py-2"
          />
          {chapters.length > 0 && (
            <Select
              aria-label={t.banks.filterByChapter}
              value={chapter}
              onChange={(e) => {
                setChapter(e.target.value)
                setPage(0)
              }}
              className="max-w-sm !py-2"
            >
              <option value="">{t.banks.allChapters}</option>
              {chapters.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          )}
        </div>

        {lastDeleted && (
          <div
            role="status"
            className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] px-4 py-2.5 text-sm"
          >
            <span>{t.banks.deletedQuestion(lastDeleted.question.originalIndex)}</span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => void handleUndoDelete()}>
                {t.common.undo}
              </Button>
              <IconButton label={t.common.dismiss} size="sm" onClick={() => setLastDeleted(null)}>
                <IconClose width={16} height={16} />
              </IconButton>
            </div>
          </div>
        )}

        <ol className="mt-4 space-y-3">
          {visible.map((q) => {
            const revealed = showAllAnswers || revealedIds.has(q.id)
            return (
              <li
                key={q.id}
                className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--oq-text-soft)]">
                      <span>{t.banks.questionNumber(q.originalIndex)}</span>
                      {q.chapter && <span className="min-w-0 wrap-anywhere">· {q.chapter}</span>}
                      {q.type !== 'single_choice' && (
                        <span className="rounded bg-indigo-soft px-1.5 py-0.5 text-indigo-ink">
                          {t.banks.questionType(q.type)}
                        </span>
                      )}
                      {q.correctOptionIds.length === 0 && (
                        <span className="rounded bg-lemon-soft px-1.5 py-0.5 text-lemon-ink">
                          {t.banks.ungradableBadge}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-base font-semibold leading-snug">
                      <MathText text={q.prompt} />
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => toggleReveal(q.id)}>
                      {revealed ? t.banks.hideAnswers : t.banks.showAnswers}
                    </Button>
                    <IconButton label={t.banks.editQuestion(q.originalIndex)} size="sm" onClick={() => openQuestionModal(q)}>
                      <IconEdit width={16} height={16} />
                    </IconButton>
                    <IconButton
                      label={t.banks.deleteQuestion(q.originalIndex)}
                      size="sm"
                      onClick={() => void handleDeleteQuestion(q.id)}
                    >
                      <IconTrash width={16} height={16} />
                    </IconButton>
                  </div>
                </div>

                <ul className="mt-3 space-y-1.5 text-sm">
                  {q.options.map((o, oi) => {
                    const isCorrect = revealed && q.correctOptionIds.includes(o.id)
                    return (
                      <li
                        key={o.id}
                        className={
                          'rounded-lg px-3 py-1.5 ' +
                          (isCorrect
                            ? 'bg-mint-soft font-semibold text-mint-ink'
                            : 'text-[var(--oq-text-soft)]')
                        }
                      >
                        <span className="mr-2 font-bold">{String.fromCharCode(65 + oi)}.</span>
                        <MathText text={o.content} />
                        {isCorrect && ' ✓'}
                      </li>
                    )
                  })}
                </ul>

                {revealed && q.explanation && (
                  <p className="mt-3 rounded-lg bg-[var(--oq-bg)] px-3.5 py-2.5 text-sm text-[var(--oq-text-soft)]">
                    <strong className="text-[var(--oq-text)]">{t.exam.explanation}: </strong>
                    <MathText text={q.explanation} />
                  </p>
                )}
              </li>
            )
          })}
        </ol>

        {totalPages > 1 && (
          <div className="mt-6 flex items-center justify-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              {t.banks.prevPage}
            </Button>
            <span className="text-sm font-semibold tabular-nums">
              {t.banks.pageOf(safePage + 1, totalPages)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            >
              {t.banks.nextPage}
            </Button>
          </div>
        )}
      </section>

      {/* Edit bank metadata */}
      <Modal
        open={editMetaOpen}
        onClose={() => setEditMetaOpen(false)}
        title={t.banks.editBank}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditMetaOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              onClick={async () => {
                await updateQuestionBankMeta(bank.id, {
                  title: metaTitle,
                  description: metaDesc,
                  subject: metaSubject || undefined,
                })
                setEditMetaOpen(false)
                refreshBank()
              }}
            >
              {t.editor.save}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            aria-label={t.banks.metaTitle}
            value={metaTitle}
            onChange={(e) => setMetaTitle(e.target.value)}
            placeholder={t.banks.metaTitle}
          />
          <Input
            aria-label={t.banks.metaSubject}
            value={metaSubject}
            onChange={(e) => setMetaSubject(e.target.value)}
            placeholder={t.banks.metaSubject}
          />
          <Textarea
            rows={2}
            aria-label={t.banks.metaDescription}
            value={metaDesc}
            onChange={(e) => setMetaDesc(e.target.value)}
            placeholder={t.banks.metaDescription}
          />
        </div>
      </Modal>

      {/* Single-question Add/Edit Modal */}
      <Modal
        open={editingQ !== null}
        onClose={() => setEditingQ(null)}
        title={editingQ ? t.banks.questionNumber(editingQ.originalIndex) : t.banks.addQuestion}
        width="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditingQ(null)}>
              {t.common.cancel}
            </Button>
            <Button onClick={() => void saveQuestionModal()}>{t.editor.save}</Button>
          </>
        }
      >
        <div className="space-y-4">
          {qError && (
            <p role="alert" className="rounded-lg bg-coral-soft px-3 py-2 text-sm font-semibold text-coral-ink">
              {qError}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Select
              aria-label={t.banks.questionTypeLabel}
              value={qType}
              onChange={(e) => setQType(e.target.value as QuestionType)}
              className="max-w-44 !py-2"
            >
              {(['single_choice', 'multiple_choice', 'true_false'] as const).map((type) => (
                <option key={type} value={type}>
                  {t.banks.questionType(type)}
                </option>
              ))}
            </Select>
            <Input
              aria-label={t.banks.chapter}
              value={qChapter}
              onChange={(e) => setQChapter(e.target.value)}
              placeholder={t.banks.chapterOptional}
              className="flex-1 !py-2"
            />
          </div>
          <Textarea
            rows={3}
            aria-label={t.banks.prompt}
            value={qPrompt}
            onChange={(e) => setQPrompt(e.target.value)}
            placeholder={t.banks.promptPlaceholder}
          />
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--oq-text-soft)]">
              {t.banks.optionsTitle}
            </p>
            {qOptions.map((opt, idx) => {
              const checked = qCorrect.includes(opt.id)
              return (
                <div key={opt.id} className="flex items-center gap-2">
                  <input
                    type={qType === 'multiple_choice' ? 'checkbox' : 'radio'}
                    name="correct-opt"
                    aria-label={t.banks.optionIsCorrect(idx + 1)}
                    checked={checked}
                    onChange={() => {
                      if (qType === 'multiple_choice') {
                        setQCorrect((prev) =>
                          prev.includes(opt.id)
                            ? prev.filter((x) => x !== opt.id)
                            : [...prev, opt.id],
                        )
                      } else {
                        setQCorrect([opt.id])
                      }
                    }}
                  />
                  <Input
                    aria-label={t.banks.option(idx + 1)}
                    value={opt.content}
                    onChange={(e) =>
                      setQOptions((prev) =>
                        prev.map((o) => (o.id === opt.id ? { ...o, content: e.target.value } : o)),
                      )
                    }
                    placeholder={t.banks.option(String.fromCharCode(65 + idx))}
                    className="!py-2"
                  />
                </div>
              )
            })}
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setQOptions((prev) => [...prev, { id: `opt-${prev.length}-${newId().slice(0, 3)}`, content: '' }])
              }
            >
              {t.banks.addOption}
            </Button>
          </div>
          <Textarea
            rows={2}
            aria-label={t.banks.explanation}
            value={qExplanation}
            onChange={(e) => setQExplanation(e.target.value)}
            placeholder={t.banks.explanationOptional}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={qLockOrder}
              onChange={(e) => setQLockOrder(e.target.checked)}
            />
            {t.banks.lockOrder}
          </label>
        </div>
      </Modal>

      {/* Confirm delete bank */}
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t.banks.deleteBank}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await deleteQuestionBank(bank.id)
                navigate('/library')
              }}
            >
              {t.banks.deleteBank}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--oq-text-soft)]">
          {t.banks.deleteBankBody(bank.title)}
        </p>
      </Modal>

      {/* Confirm reset progress */}
      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title={t.banks.resetProgress}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await resetBankProgress(bank.id)
                setConfirmReset(false)
                refreshProgress()
                refreshAttempts()
                refreshActive()
              }}
            >
              {t.banks.resetAction}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--oq-text-soft)]">
          {t.banks.resetBody(bank.title)}
        </p>
      </Modal>
    </Page>
  )
}
