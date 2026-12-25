import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Page } from '../components/layout/AppShell'
import { MathText } from '../components/MathText'
import { Button } from '../components/ui/Button'
import { Input, Select, Textarea } from '../components/ui/Input'
import { Segmented } from '../components/ui/Toggle'
import { useAsync } from '../hooks/useAsync'
import { listFolders } from '../store/sets'
import { BankExistsError, saveQuestionBankWithQuestions } from '../store/questionBanks'
import {
  decodeText,
  findExistingBankConflict,
  parseQuestionBankInput,
  type ImportFormat,
  type ParseBankReport,
} from '../lib/questionImport'
import type { QuestionBank } from '../lib/questionSchema'
import { newId } from '../lib/id'
import { t } from '../i18n/vi'

const PREVIEW_PAGE_SIZE = 20

export default function ImportBank() {
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const { value: folders = [] } = useAsync(listFolders, [])

  const [step, setStep] = useState<'source' | 'preview'>('source')
  const [rawText, setRawText] = useState('')
  const [fileName, setFileName] = useState('')
  const [format, setFormat] = useState<ImportFormat>('auto')
  const [titleOverride, setTitleOverride] = useState('')
  const [subjectOverride, setSubjectOverride] = useState('')
  const [folderId, setFolderId] = useState('')
  const [dragging, setDragging] = useState(false)
  const [conflict, setConflict] = useState<QuestionBank | null>(null)
  const [checkedKey, setCheckedKey] = useState('')
  const [conflictAction, setConflictAction] = useState<'new' | 'overwrite'>('new')
  const [encodingError, setEncodingError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [previewPage, setPreviewPage] = useState(0)
  const lastMetaSigRef = useRef('')

  const report: ParseBankReport | null = useMemo(() => {
    if (!rawText.trim()) return null
    const fallbackTitle = fileName.replace(/\.(json|csv|tsv|txt)$/i, '').trim() || t.bankImport.untitled
    return parseQuestionBankInput(rawText, { format, fallbackTitle })
  }, [rawText, format, fileName])

  const conflictKey =
    step === 'preview' && report
      ? `${report.bankMeta.id ?? ''}|${titleOverride.trim() || report.bankMeta.title}`
      : ''
  const conflictChecking = Boolean(conflictKey) && checkedKey !== conflictKey

  useEffect(() => {
    if (!conflictKey || !report) return
    let alive = true
    const effectiveTitle = titleOverride.trim() || report.bankMeta.title
    void findExistingBankConflict({ ...report.bankMeta, title: effectiveTitle }).then((found) => {
      if (!alive) return
      setConflict((prev) => {
        if (prev?.id !== found?.id) setConflictAction('new')
        return found ?? null
      })
      setCheckedKey(conflictKey)
    })
    return () => {
      alive = false
    }
  }, [conflictKey, report, titleOverride])

  const loadFile = async (file: File | undefined) => {
    if (!file) return
    setEncodingError('')
    setFileName(file.name)
    setTitleOverride('')
    setSubjectOverride('')
    setConflict(null)
    setConflictAction('new')
    lastMetaSigRef.current = ''
    const bytes = await file.arrayBuffer()
    const text = decodeText(bytes)
    if (text === null) {
      setRawText('')
      setEncodingError(t.bankImport.badEncoding)
      return
    }
    setRawText(text)
    if (file.name.toLowerCase().endsWith('.json')) setFormat('json')
    else if (file.name.toLowerCase().endsWith('.tsv')) setFormat('tsv')
    else if (file.name.toLowerCase().endsWith('.csv')) setFormat('csv')
    else setFormat('auto')
  }

  const goPreview = () => {
    if (!report) return
    const sig = `${report.bankMeta.id ?? ''}|${report.bankMeta.title}|${report.bankMeta.subject ?? ''}`
    if (sig !== lastMetaSigRef.current) {
      setTitleOverride(report.bankMeta.title)
      setSubjectOverride(report.bankMeta.subject ?? '')
      setConflict(null)
      setConflictAction('new')
      lastMetaSigRef.current = sig
    } else {
      if (!titleOverride.trim() && report.bankMeta.title) setTitleOverride(report.bankMeta.title)
      if (!subjectOverride.trim() && report.bankMeta.subject) setSubjectOverride(report.bankMeta.subject)
    }
    setPreviewPage(0)
    setSaveError('')
    setStep('preview')
  }

  const commit = async () => {
    if (!report || report.errors.length > 0 || report.questions.length === 0 || saving || conflictChecking) return
    setSaving(true)
    setSaveError('')
    try {
      const targetId =
        conflict && conflictAction === 'overwrite'
          ? conflict.id
          : conflict
            ? newId()
            : report.bankMeta.id || newId()
      const saved = await saveQuestionBankWithQuestions(
        {
          id: targetId,
          title: titleOverride.trim() || report.bankMeta.title,
          description: report.bankMeta.description,
          subject: subjectOverride.trim() || report.bankMeta.subject,
          folderId: folderId || undefined,
          tags: report.bankMeta.tags,
        },
        report.questions,
        { overwrite: conflict !== null && conflictAction === 'overwrite' },
      )
      navigate(`/bank/${saved.id}`)
    } catch (err) {
      if (err instanceof BankExistsError) {
        setConflict(err.bank)
        setConflictAction('new')
      } else {
        setSaveError(err instanceof Error ? err.message : t.importBank.saveFailed)
      }
    } finally {
      setSaving(false)
    }
  }

  const pageStart = previewPage * PREVIEW_PAGE_SIZE
  const previewSlice = report?.questions.slice(pageStart, pageStart + PREVIEW_PAGE_SIZE) ?? []
  const totalPages = report ? Math.max(1, Math.ceil(report.questions.length / PREVIEW_PAGE_SIZE)) : 1

  return (
    <Page width="max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{t.banks.importBank}</h1>
          <p className="mt-1 text-sm text-[var(--oq-text-soft)]">
            {t.importBank.intro}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => navigate('/library')}>
          {t.importBank.backToLibrary}
        </Button>
      </div>

      {step === 'source' ? (
        <div className="mt-6 space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              void loadFile(e.dataTransfer.files?.[0])
            }}
            className={
              'rounded-xl border-2 border-dashed p-5 text-center transition-colors ' +
              (dragging
                ? 'border-indigo-oq bg-indigo-soft'
                : 'border-[var(--oq-line)] bg-[var(--oq-surface)]')
            }
          >
            <input
              ref={fileRef}
              type="file"
              accept=".json,.csv,.tsv,application/json,text/csv,text/tab-separated-values"
              aria-label={t.importBank.fileField}
              onChange={(e) => {
                void loadFile(e.target.files?.[0])
                // Otherwise choosing the same, just corrected file again fires no event.
                e.target.value = ''
              }}
              className="sr-only"
            />
            <p className="text-sm font-semibold">
              {fileName ? t.importBank.fileChosen(fileName) : t.importBank.dropHint}
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                {t.importBank.chooseFile}
              </Button>
              {(rawText || encodingError) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setRawText('')
                    setFileName('')
                    setFormat('auto')
                    setTitleOverride('')
                    setSubjectOverride('')
                    setConflict(null)
                    setConflictAction('new')
                    setEncodingError('')
                    setSaveError('')
                    lastMetaSigRef.current = ''
                    if (fileRef.current) fileRef.current.value = ''
                  }}
                >
                  {t.importBank.clear}
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold">{t.importBank.formatLabel}</span>
            <Segmented
              value={format}
              onChange={setFormat}
              label={t.importBank.formatLabel}
              options={[
                { value: 'auto', label: t.importBank.formatAuto },
                { value: 'json', label: 'JSON' },
                { value: 'csv', label: 'CSV' },
                { value: 'tsv', label: 'TSV' },
              ]}
            />
          </div>

          <div>
            <label htmlFor="bank-raw-input" className="mb-1.5 block text-sm font-semibold">
              {t.importBank.pasteLabel}
            </label>
            <Textarea
              id="bank-raw-input"
              aria-label={t.importBank.pasteField}
              rows={10}
              className="short:h-28 font-mono"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={t.importBank.pastePlaceholder}
            />
          </div>

          {encodingError && (
            <div role="alert" className="rounded-lg bg-coral-soft px-4 py-3 text-sm font-semibold text-coral-ink">
              {encodingError}
            </div>
          )}

          {report && (
            <div
              role="status"
              className={
                'rounded-lg px-4 py-3 text-sm font-semibold ' +
                (report.errors.length > 0
                  ? 'bg-coral-soft text-coral-ink'
                  : report.warnings.length > 0
                    ? 'bg-lemon-soft text-lemon-ink'
                    : 'bg-mint-soft text-mint-ink')
              }
            >
              {t.importBank.detectedFormatLabel} <code>{report.detectedFormat}</code>
              {t.importBank.quickStats(
                report.stats.total,
                report.stats.valid,
                report.stats.errorCount,
                report.stats.warningCount,
              )}
            </div>
          )}

          <div className="flex justify-end gap-3">
            <Button onClick={goPreview} disabled={!rawText.trim()}>
              {t.importBank.previewAction}
            </Button>
          </div>
        </div>
      ) : (
        report && (
          <div className="mt-6 space-y-5">
            <div className="grid gap-4 rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-5 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="bank-title" className="mb-1 block text-xs font-semibold text-[var(--oq-text-soft)]">
                  {t.banks.metaTitle}
                </label>
                <Input
                  id="bank-title"
                  aria-label={t.banks.metaTitle}
                  value={titleOverride}
                  onChange={(e) => setTitleOverride(e.target.value)}
                  placeholder={t.importBank.titlePlaceholder}
                />
              </div>
              <div>
                <label htmlFor="bank-subject" className="mb-1 block text-xs font-semibold text-[var(--oq-text-soft)]">
                  {t.importBank.subjectOptional}
                </label>
                <Input
                  id="bank-subject"
                  aria-label={t.banks.metaSubject}
                  value={subjectOverride}
                  onChange={(e) => setSubjectOverride(e.target.value)}
                  placeholder={t.importBank.subjectPlaceholder}
                />
              </div>
              {folders.length > 0 && (
                <div className="sm:col-span-3">
                  <label className="text-xs font-semibold text-[var(--oq-text-soft)]">
                    {t.set.folder}
                    <Select
                      value={folderId}
                      onChange={(e) => setFolderId(e.target.value)}
                      className="mt-1 !py-2"
                    >
                      <option value="">{t.importBank.noFolder}</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-3.5">
                <p className="text-xs text-[var(--oq-text-soft)]">{t.importBank.statTotal}</p>
                <p className="mt-1 text-xl font-bold tabular-nums">{report.stats.total}</p>
              </div>
              <div className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-3.5">
                <p className="text-xs text-[var(--oq-text-soft)]">{t.importBank.statValid}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-mint-ink">
                  {report.stats.valid}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-3.5">
                <p className="text-xs text-[var(--oq-text-soft)]">{t.importBank.statErrors}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-coral-ink">
                  {report.stats.errorCount}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-3.5">
                <p className="text-xs text-[var(--oq-text-soft)]">{t.importBank.statWarnings}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-lemon-ink">
                  {report.stats.warningCount}
                </p>
              </div>
            </div>

            {report.errors.length > 0 && (
              <div role="alert" className="rounded-xl bg-coral-soft p-4 text-sm text-coral-ink">
                <p className="font-bold">{t.importBank.errorsHeading(report.errors.length)}</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {report.errors.slice(0, 20).map((err, i) => (
                    <li key={i}>{err.message}</li>
                  ))}
                  {report.errors.length > 20 && (
                    <li>{t.importBank.moreErrors(report.errors.length - 20)}</li>
                  )}
                </ul>
              </div>
            )}

            {report.warnings.length > 0 && (
              <div role="status" className="rounded-xl bg-lemon-soft p-4 text-sm text-lemon-ink">
                <p className="font-bold">{t.importBank.warningsHeading(report.warnings.length)}</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {report.warnings.slice(0, 10).map((w, i) => (
                    <li key={i}>{w.message}</li>
                  ))}
                  {report.warnings.length > 10 && (
                    <li>{t.importBank.moreWarnings(report.warnings.length - 10)}</li>
                  )}
                </ul>
              </div>
            )}

            {conflict && (
              <div className="rounded-xl border border-indigo-oq bg-indigo-soft p-4 text-sm">
                <p className="font-bold">
                  {t.importBank.conflictHeading(conflict.title, conflict.questionCount)}
                </p>
                <div className="mt-2 flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="radio"
                      name="conflict"
                      checked={conflictAction === 'new'}
                      onChange={() => setConflictAction('new')}
                    />
                    {t.importBank.conflictKeepBoth}
                  </label>
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="radio"
                      name="conflict"
                      checked={conflictAction === 'overwrite'}
                      onChange={() => setConflictAction('overwrite')}
                    />
                    {t.importBank.conflictOverwrite}
                  </label>
                </div>
              </div>
            )}

            {saveError && (
              <div role="alert" className="rounded-lg bg-coral-soft px-4 py-3 text-sm font-semibold text-coral-ink">
                {saveError}
              </div>
            )}

            {previewSlice.length > 0 && (
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-base font-bold">
                    {t.importBank.previewHeading(
                      pageStart + 1,
                      Math.min(pageStart + PREVIEW_PAGE_SIZE, report.questions.length),
                      report.questions.length,
                    )}
                  </h2>
                  {totalPages > 1 && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={previewPage === 0}
                        onClick={() => setPreviewPage((p) => p - 1)}
                      >
                        {t.banks.prevPage}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={previewPage >= totalPages - 1}
                        onClick={() => setPreviewPage((p) => p + 1)}
                      >
                        {t.banks.nextPage}
                      </Button>
                    </div>
                  )}
                </div>
                <ol className="space-y-3">
                  {previewSlice.map((q) => (
                    <li
                      key={`${q.originalIndex}-${q.id}`}
                      className="rounded-xl border border-[var(--oq-line)] bg-[var(--oq-surface)] p-4 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--oq-text-soft)]">
                        <span className="font-bold">
                          {t.banks.questionNumber(q.originalIndex)} · <code>{q.id}</code> · {t.banks.questionType(q.type)}
                        </span>
                        <span className="flex min-w-0 flex-wrap items-center gap-2">
                          {q.chapter && <span className="min-w-0 wrap-anywhere">{q.chapter}</span>}
                          {q.correctOptionIds.length === 0 && (
                            <span className="font-semibold text-lemon-ink">{t.banks.ungradableBadge}</span>
                          )}
                          {q.lockOptionOrder && (
                            <span className="font-semibold text-indigo-ink">
                              {t.banks.orderLockedBadge}
                            </span>
                          )}
                        </span>
                      </div>
                      <p className="mt-2 font-semibold">
                        <MathText text={q.prompt} />
                      </p>
                      <ul className="mt-2 space-y-1 pl-4">
                        {q.options.map((o, oi) => {
                          const isCorrect = q.correctOptionIds.includes(o.id)
                          return (
                            <li
                              key={o.id}
                              className={isCorrect ? 'font-semibold text-mint-ink' : 'text-[var(--oq-text-soft)]'}
                            >
                              {String.fromCharCode(65 + oi)}. <MathText text={o.content} />
                              {isCorrect && ' ✓'}
                            </li>
                          )
                        })}
                      </ul>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <div className="sticky bottom-0 max-md:bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom,0px))] z-20 -mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--oq-line)] bg-[var(--oq-surface)]/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[var(--oq-text-soft)]">
                <span>
                  {t.importBank.footerValid} <strong className="text-mint-ink">{report.stats.valid}</strong>/{report.stats.total}
                </span>
                <span>
                  {t.importBank.footerErrors} <strong className={report.stats.errorCount > 0 ? 'text-coral-ink' : ''}>{report.stats.errorCount}</strong>
                </span>
                <span>
                  {t.importBank.footerWarnings} <strong className={report.stats.warningCount > 0 ? 'text-lemon-ink' : ''}>{report.stats.warningCount}</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setStep('source')}>
                  {t.importBank.backToEdit}
                </Button>
                <Button
                  size="sm"
                  onClick={() => void commit()}
                  disabled={saving || conflictChecking || report.errors.length > 0 || report.questions.length === 0}
                >
                  {saving ? t.importBank.saving : t.importBank.saveBank(report.questions.length)}
                </Button>
              </div>
            </div>
          </div>
        )
      )}
    </Page>
  )
}
