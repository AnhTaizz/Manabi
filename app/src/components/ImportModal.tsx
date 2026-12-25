import { useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import { t } from '../i18n/vi'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'
import { Input, Textarea } from './ui/Input'
import {
  DEFAULT_IMPORT_OPTIONS,
  parseImport,
  suggestSeparator,
  tidyPaste,
  type ImportOptions,
  type RowSeparator,
  type TermSeparator,
} from '../lib/parseImport'
import { isComplete } from '../lib/complete'
import { readImport, writeImport } from '../lib/draft'
import { ignoreRepeatClick } from '../lib/repeatClick'
import type { Term } from '../lib/types'

const TERM_CHOICES: Array<{ value: TermSeparator; label: string }> = [
  { value: 'tab', label: t.import.tab },
  { value: 'comma', label: t.import.comma },
  { value: 'dash', label: t.import.dash },
  { value: 'custom', label: t.import.custom },
]

const ROW_CHOICES: Array<{ value: RowSeparator; label: string }> = [
  { value: 'newline', label: t.import.newline },
  { value: 'blankline', label: t.import.blankline },
  { value: 'semicolon', label: t.import.semicolon },
  { value: 'custom', label: t.import.custom },
]

function Radios<T extends string>({
  legend,
  value,
  choices,
  onChange,
}: {
  legend: string
  value: T
  choices: Array<{ value: T; label: string }>
  onChange: (value: T) => void
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-xs font-bold text-[var(--oq-text-faint)]">
        {legend}
      </legend>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <button
            key={choice.value}
            type="button"
            onClick={() => onChange(choice.value)}
            aria-pressed={value === choice.value}
            className={
              'touch-target rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition-colors active:bg-[var(--oq-surface-2)] ' +
              (value === choice.value
                ? 'border-indigo-oq bg-indigo-soft text-indigo-ink'
                : 'border-[var(--oq-line)] text-[var(--oq-text-soft)] hover:text-[var(--oq-text)]')
            }
          >
            {choice.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

const LOOKS_LIKE = {
  list: t.import.looksLikeList,
  csv: t.import.looksLikeCsv,
  fence: t.import.looksLikeFence,
  romaji: t.import.looksLikeRomaji,
}

const PREVIEW_ROWS = 40
const HELP_WHEN_FILLED = 'max-sm:hidden short:hidden'

/**
 * Closing keeps what was pasted, however it is closed: a phone's back gesture
 * says nothing about wanting to lose a list. Only importing it or "Bỏ nội dung"
 * empties the box.
 */
export function ImportModal({
  setId,
  open,
  onClose,
  onImport,
  onPending,
}: {
  /** The set being edited, or undefined for a new one. Its contents stay its own. */
  setId: string | undefined
  open: boolean
  onClose: () => void
  onImport: (terms: Term[]) => void
  /** Whether something is waiting in the box. */
  onPending: (pending: boolean) => void
}) {
  const [saved] = useState(() => readImport(setId))
  const [text, setText] = useState(saved?.text ?? '')
  const [options, setOptions] = useState<ImportOptions>(saved?.options ?? DEFAULT_IMPORT_OPTIONS)
  /** What the box held before it was tidied, until it is edited again. */
  const [undo, setUndo] = useState(saved?.undo ?? null)

  const pending = text.trim() !== ''
  useEffect(() => {
    writeImport(setId, pending ? { text, options, undo } : null)
    onPending(pending)
  }, [setId, pending, text, options, undo, onPending])

  const preview = useMemo(() => parseImport(text, options), [text, options])

  const missing = preview.filter((term) => !isComplete(term)).length
  const tidied = useMemo(() => tidyPaste(text), [text])
  const suggestion = useMemo(() => suggestSeparator(preview), [preview])

  const empty = () => {
    // The dialog fades out under the pointer, with the page right behind it.
    ignoreRepeatClick()
    setText('')
    setUndo(null)
    onClose()
  }

  const commit = () => {
    if (preview.length === 0) return
    onImport(preview)
    empty()
  }

  const discard = () => {
    setOptions(DEFAULT_IMPORT_OPTIONS)
    empty()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.import.title}
      width="max-w-2xl"
      // Not in the scrolling part: there the dialog's own buttons hid it on a
      // phone, and unusable cards were imported unseen.
      notice={
        (tidied !== null || undo !== null || missing > 0) && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-lemon-soft px-6 py-2.5 text-sm font-semibold text-lemon-ink"
          >
            <span className="min-w-0 flex-1 basis-52">
              {tidied !== null
                ? LOOKS_LIKE[tidied.kind]
                : undo !== null
                  ? t.import.tidied(undo.dropped, undo.romaji)
                  : t.import.missing(missing, preview.length)}
            </span>
            {tidied !== null ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setUndo({ text, dropped: tidied.dropped, romaji: tidied.romaji })
                  setText(tidied.text)
                  setOptions(DEFAULT_IMPORT_OPTIONS)
                }}
              >
                {t.import.tidy}
              </Button>
            ) : undo !== null ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setText(undo.text)
                  setUndo(null)
                }}
              >
                {t.common.undo}
              </Button>
            ) : (
              suggestion && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setOptions((o) => ({ ...o, ...suggestion.options }))}
                >
                  {t.import.useSuggestion(suggestion.name)}
                </Button>
              )
            )}
          </div>
        )
      }
      footer={
        <>
          <Button variant="ghost" onClick={pending ? discard : onClose}>
            {pending ? t.import.discard : t.common.cancel}
          </Button>
          <Button onClick={commit} disabled={preview.length === 0}>
            {preview.length > 0 ? t.import.submitN(preview.length, missing) : t.import.submit}
          </Button>
        </>
      }
    >
      {/* Once there is something to look at, a small screen has no room for both. */}
      <p className={clsx('mb-3 text-sm text-[var(--oq-text-soft)]', pending && HELP_WHEN_FILLED)}>
        {t.import.intro}
      </p>
      <details className={clsx(pending && HELP_WHEN_FILLED, 'mb-4 rounded-lg border border-[var(--oq-line)] px-4 text-sm')}>
        <summary className="cursor-pointer py-2.5 font-semibold">{t.import.aiSummary}</summary>
        <p className="text-[var(--oq-text-soft)]">{t.import.aiBody}</p>
        <p className="my-3 select-all rounded-md bg-[var(--oq-bg)] px-3 py-2">{t.import.aiPrompt}</p>
      </details>
      <Textarea
        rows={7}
        className="short:h-28 tiny:h-20"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setUndo(null)
        }}
        data-autofocus
        placeholder={t.import.placeholder}
        aria-label={t.import.field}
      />

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div className="space-y-3">
          <Radios
            legend={t.import.betweenSides}
            value={options.termSeparator}
            choices={TERM_CHOICES}
            onChange={(termSeparator) => setOptions((o) => ({ ...o, termSeparator }))}
          />
          {options.termSeparator === 'custom' && (
            <Input
              value={options.customTerm ?? ''}
              onChange={(e) => setOptions((o) => ({ ...o, customTerm: e.target.value }))}
              placeholder={t.import.customSidePlaceholder}
              aria-label={t.import.customSide}
            />
          )}
        </div>
        <div className="space-y-3">
          <Radios
            legend={t.import.betweenRows}
            value={options.rowSeparator}
            choices={ROW_CHOICES}
            onChange={(rowSeparator) => setOptions((o) => ({ ...o, rowSeparator }))}
          />
          {options.rowSeparator === 'custom' && (
            <Input
              value={options.customRow ?? ''}
              onChange={(e) => setOptions((o) => ({ ...o, customRow: e.target.value }))}
              placeholder={t.import.customRowPlaceholder}
              aria-label={t.import.customRow}
            />
          )}
        </div>
      </div>

      {preview.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-[13px] font-bold text-[var(--oq-text-soft)]">
            {t.import.preview}
          </p>
          <div className="rounded-lg border border-[var(--oq-line)]">
            {preview.slice(0, PREVIEW_ROWS).map((term, i) => (
              <div
                key={term.id}
                className={
                  'grid grid-cols-2 gap-4 px-4 py-2.5 text-sm ' +
                  (i % 2 ? 'bg-[var(--oq-bg)]' : '')
                }
              >
                {term.term ? (
                  <span className="truncate font-semibold">
                    {term.term}
                    {term.reading && (
                      <span className="ml-2 font-normal text-[var(--oq-text-soft)]">{term.reading}</span>
                    )}
                  </span>
                ) : (
                  <span className="font-semibold text-lemon-ink">{t.import.noTerm}</span>
                )}
                {term.definition ? (
                  <span className="truncate text-[var(--oq-text-soft)]">{term.definition}</span>
                ) : (
                  <span className="font-semibold text-lemon-ink">{t.import.noDefinition}</span>
                )}
              </div>
            ))}
          </div>
          {preview.length > PREVIEW_ROWS && (
            <p className="mt-2 text-[13px] text-[var(--oq-text-soft)]">
              {t.import.previewMore(preview.length - PREVIEW_ROWS)}
            </p>
          )}
        </div>
      )}
    </Modal>
  )
}
